/** Loads a build of the extension in Chromium and opens its popup over a fixture page. */

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import axe from 'axe-core';
import { chromium } from 'playwright';
import { buildExtension } from '../scripts/build.mjs';

export const LINKEDIN = 'https://www.linkedin.com/jobs/view/4200000001/';
export const GMAIL_MESSAGE = 'https://mail.google.com/mail/u/1/#inbox/message';
export const GMAIL_OTHER = 'https://mail.google.com/mail/u/1/#inbox/other';
export const GMAIL_LIST = 'https://mail.google.com/mail/u/1/#inbox';
export const COMPANY_SITE = 'https://careers.example.com/about';
export const CLOSED_PAGE = 'https://private.example.org/';

const FIXTURES = {
  [LINKEDIN]: 'linkedin.html',
  [GMAIL_MESSAGE]: 'gmail-message.html',
  [GMAIL_OTHER]: 'gmail-other.html',
  [GMAIL_LIST]: 'gmail-list.html',
};

/**
 * A toolbar click grants activeTab, which Playwright cannot do. The test build
 * is given these two hosts instead; the shipped manifest is not.
 */
const withTestHosts = (manifest) => ({
  ...manifest,
  host_permissions: [...manifest.host_permissions, 'https://mail.google.com/*', 'https://careers.example.com/*'],
});

export async function openExtension({ prod = false } = {}) {
  const work = await mkdtemp(join(tmpdir(), 'job-logger-e2e-'));
  const outdir = join(work, 'extension');
  await buildExtension({ prod, outdir, editManifest: withTestHosts });
  const context = await chromium.launchPersistentContext(join(work, 'profile'), {
    channel: 'chromium',
    args: [`--disable-extensions-except=${outdir}`, `--load-extension=${outdir}`],
  });
  await context.route(/^https:/, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>About us</h1>' }));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;

  return {
    worker,
    context,
    /** @param {string} [html] a page to use instead of the fixture */
    async openPopup(url, html) {
      const page = await context.newPage();
      if (html || FIXTURES[url]) {
        const body = html ?? await readFile(join(import.meta.dirname, FIXTURES[url]), 'utf8');
        await page.route(/^https:/, (route) => route.fulfill({ contentType: 'text/html', body }));
      }
      await page.goto(url);
      const tab = await worker.evaluate(async () => {
        const [{ id: tabId }] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        return { id: tabId };
      });
      const popup = await context.newPage();
      const errors = [];
      popup.on('pageerror', (err) => errors.push(err.message));
      await popup.setViewportSize({ width: 400, height: 600 });
      // Opened as a tab, the popup would find itself instead of the page under it.
      await popup.addInitScript((active) => {
        chrome.tabs.query = async () => [active];
      }, { ...tab, url });
      await popup.goto(`chrome-extension://${id}/popup.html`);
      return { popup, page, errors };
    },
    async close() {
      await context.close();
      await rm(work, { recursive: true, force: true });
    },
  };
}

/** WCAG A and AA problems in the popup as it is now. */
export async function accessibilityProblems(popup) {
  // Extension pages forbid injected script tags, so axe is evaluated instead.
  await popup.evaluate(axe.source);
  const { violations } = await popup.evaluate(() => globalThis.axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }));
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.target}`));
}

/** Replaces Google sign-in and the Sheets API inside the worker with an in-memory sheet. */
export function fakeGoogle(worker) {
  return worker.evaluate(() => {
    const google = { signedIn: false, missing: false, offline: false, delay: 0, tokenDelay: 0, lose: '', cut: false, rows: null, created: 0 };
    globalThis.google = google;
    const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    chrome.identity.getAuthToken = async ({ interactive }) => {
      await wait(google.tokenDelay);
      if (interactive) google.signedIn = true;
      if (!google.signedIn) throw new Error('OAuth2 not granted or revoked.');
      return { token: 'test' };
    };
    chrome.identity.clearAllCachedAuthTokens = async () => {};
    const plain = (value) => String(value ?? '').replace(/^'/, '');
    globalThis.fetch = async (url, { method, body }) => {
      await wait(google.delay);
      if (google.cut || (google.offline && method === 'POST')) throw new TypeError('Failed to fetch');
      const data = body && JSON.parse(body);
      const reply = (json, status = 200) => new Response(JSON.stringify(json), { status });
      if (method === 'POST' && url.endsWith('/spreadsheets')) {
        google.rows = [data.sheets[0].data[0].rowData[0].values.map((cell) => cell.userEnteredValue.stringValue)];
        google.missing = false;
        google.created += 1;
        return reply({ spreadsheetId: `sheet${google.created}` });
      }
      if (google.missing) return reply({ error: { message: 'Requested entity was not found.' } }, 404);
      if (url.includes(':append')) {
        google.rows.push(data.values[0].map(plain));
        // The row is in, but its answer never arrives. After 'all', nothing else does either.
        if (google.lose) {
          google.cut = google.lose === 'all';
          throw new TypeError('Failed to fetch');
        }
      }
      if (url.includes(':batchUpdate')) {
        for (const { range, values } of data.data) {
          const [, letter, row] = range.match(/!([A-Z])(\d+)/);
          google.rows[row - 1][letter.charCodeAt(0) - 65] = plain(values[0][0]);
        }
      }
      return reply({ values: google.rows });
    };
  });
}
