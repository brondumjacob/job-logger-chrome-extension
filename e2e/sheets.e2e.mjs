import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { expect } from './expect.mjs';
import { COMPANY_SITE, GMAIL_LIST, LINKEDIN, fakeGoogle, openExtension } from './harness.mjs';

let extension;
before(async () => {
  extension = await openExtension({ prod: true });
  await fakeGoogle(extension.worker);
});
after(() => extension?.close());

const focused = (popup) => popup.evaluate(() => document.activeElement.id);
const google = () => extension.worker.evaluate(() => globalThis.google);

test('production: sign in, save, lose the tracker, recover, disconnect', async () => {
  const { popup, errors } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company').toHaveValue('3 Bridge Networks');
  assert.equal(await popup.locator('#dev').isVisible(), false);

  await popup.click('#submit');
  await expect(popup, '#alert').toHaveText('Sign in with Google');
  await popup.click('#google');
  await popup.locator('#sign-in').waitFor({ state: 'hidden' });
  assert.equal(await focused(popup), 'submit');

  await popup.click('#submit');
  await expect(popup, '#receipt').toHaveText('Logged');
  assert.equal(await popup.locator('#receipt-link').getAttribute('href'), 'https://docs.google.com/spreadsheets/d/sheet1');
  assert.equal((await google()).rows[1][2], '3 Bridge Networks');

  await extension.worker.evaluate(() => { globalThis.google.missing = true; });
  await popup.fill('#role', 'Controller');
  await popup.click('#submit');
  await expect(popup, '#alert').toHaveText('could not be opened');
  await set({ offline: true });
  await popup.click('#alert-action');
  await expect(popup, '#alert').toHaveText('did not confirm your new tracker');
  assert.equal(await focused(popup), 'submit');
  await set({ offline: false });
  await popup.click('#submit');
  await expect(popup, '#alert').toHaveText('could not be opened');
  await popup.click('#alert-action');
  await expect(popup, '#receipt').toHaveText('Logged Controller');
  assert.equal((await google()).created, 2);

  await popup.click('#settings-toggle');
  await popup.click('#disconnect');
  await expect(popup, '#account').toHaveText('Disconnected');
  assert.equal(await focused(popup), 'settings-toggle');
  const reopened = await extension.openPopup(LINKEDIN);
  await reopened.popup.locator('#sign-in').waitFor();
  assert.deepEqual(errors, []);
});

const set = (changes) => extension.worker.evaluate((values) => Object.assign(globalThis.google, values), changes);
const COMPANY = '3 Bridge Networks';

async function ready(role) {
  const { popup } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company').toHaveValue(COMPANY);
  await popup.fill('#role', role);
  return popup;
}
const saved = async (role) => (await google()).rows.filter((row) => row[3] === role);

test('production: slow and broken connections never lose or double a save', async () => {
  const first = await ready('Warm-up');
  if (await first.locator('#sign-in').isVisible()) await first.click('#google');
  await first.locator('#sign-in').waitFor({ state: 'hidden' });
  await first.click('#submit');
  await expect(first, '#receipt').toHaveText('Logged');

  // Closed during the duplicate check: it is still saved, and said so next time.
  await set({ delay: 300 });
  const closed = await ready('Closed Early');
  await closed.click('#submit');
  await closed.close();
  const reopened = (await extension.openPopup(LINKEDIN)).popup;
  await expect(reopened, '#receipt').toHaveText('Logged Closed Early');
  assert.equal((await saved('Closed Early')).length, 1);

  // Nothing can be edited or sent again while a save is under way.
  const busy = await ready('Busy');
  await busy.click('#submit');
  await busy.locator('main[inert]').waitFor({ state: 'attached' });
  assert.equal(await busy.innerText('#progress'), 'Saving…');
  assert.equal(await focused(busy), 'submit');
  assert.equal(await busy.locator('#submit').isDisabled(), true);
  await busy.keyboard.press('Enter');
  await expect(busy, '#receipt').toHaveText('Logged Busy');
  assert.equal((await saved('Busy')).length, 1);

  // Failed after closing: the reason and the form are both there next time.
  await set({ offline: true });
  const failing = await ready('Offline');
  await failing.click('#submit');
  await failing.close();
  const after = (await extension.openPopup(LINKEDIN)).popup;
  await expect(after, '#alert').toHaveText('Not saved.');
  assert.equal(await after.locator('#role').inputValue(), 'Offline');
  await set({ offline: false, delay: 0 });
  await after.click('#submit');
  await expect(after, '#receipt').toHaveText('Logged Offline');
  assert.equal((await saved('Offline')).length, 1);
});

test('production: signing in checks for the company already typed', async () => {
  await set({ signedIn: false });
  const { popup } = await extension.openPopup(LINKEDIN);
  await popup.locator('#sign-in').waitFor();
  await expect(popup, '#company').toHaveValue(COMPANY);
  assert.equal(await popup.innerText('#company-note'), '');
  // With the sign-in box above it, the list of recruiters still leaves the form in view.
  const list = (await extension.openPopup(GMAIL_LIST)).popup;
  await list.locator('#sign-in').waitFor();
  await list.locator('.recruiter').first().waitFor();
  const [bottom, footer] = await list.evaluate(() => ['company', 'submit'].map((id) => document.getElementById(id).getBoundingClientRect()[id === 'submit' ? 'top' : 'bottom']));
  assert.ok(bottom < footer, `company ends at ${bottom}, button starts at ${footer}`);
  await popup.click('#google');
  await expect(popup, '#company-note').toHaveText(COMPANY);
});

async function activeUrl(wanted) {
  let url;
  for (let i = 0; i < 40 && url !== wanted; i += 1) {
    url = await extension.worker.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.url);
  }
  return url;
}

test('production: a save that fails after moving on is shown on the next page', async () => {
  await set({ delay: 300, offline: true });
  const popup = await ready('Moved On');
  await popup.click('#submit');
  await popup.close();
  await extension.worker.evaluate(() => new Promise((resolve) => { setTimeout(resolve, 1200); }));
  await set({ delay: 0, offline: false });

  const next = (await extension.openPopup(COMPANY_SITE)).popup;
  await expect(next, '#alert').toHaveText(`Not saved: Moved On at ${COMPANY}.`);
  assert.equal(await next.locator('#alert-action').innerText(), 'Go back to it');
  await next.click('#alert-action').catch(() => {});
  assert.equal(await activeUrl(LINKEDIN), LINKEDIN);
  assert.ok(extension.context.pages().some((page) => page.url() === COMPANY_SITE), 'the page they were on is still open');
  const back = (await extension.openPopup(LINKEDIN)).popup;
  await expect(back, '#role').toHaveValue('Moved On');
});

test('production: the recruiter list does not wait for Google', async () => {
  await set({ delay: 1500 });
  const { popup } = await extension.openPopup(GMAIL_LIST);
  await popup.locator('.recruiter').first().waitFor({ timeout: 1200 });
  await set({ delay: 0 });
});

test('production: a slow sign-in check never holds up or undoes typing', async () => {
  const before = await ready('Old draft');
  await before.close();
  await set({ tokenDelay: 1500 });
  const { popup } = await extension.openPopup(LINKEDIN);
  await popup.waitForFunction(() => document.getElementById('role').value === 'Old draft', null, { timeout: 1000 });
  await popup.fill('#role', 'Newer');
  await popup.locator('#open-tracker').waitFor();
  assert.equal(await popup.locator('#role').inputValue(), 'Newer');
  await set({ tokenDelay: 0 });
});

test('production: a lost answer is checked, and never reported as not saved', async () => {
  await set({ lose: 'reply' });
  const checked = await ready('Answer Lost');
  await checked.click('#submit');
  await expect(checked, '#receipt').toHaveText('Logged Answer Lost');
  assert.equal((await saved('Answer Lost')).length, 1);

  await set({ lose: 'all' });
  const unsure = await ready('Unsure');
  await unsure.click('#submit');
  await expect(unsure, '#alert').toHaveText('may or may not be saved');
  assert.doesNotMatch(await unsure.innerText('#alert'), /Not saved/);
  await set({ lose: '', cut: false });
});

test('production: an old lookup never replaces a newer one', async () => {
  const popup = await ready('Anything');
  await popup.waitForFunction(() => document.getElementById('company-note').textContent);
  await popup.fill('#company', 'Nobody');
  await popup.locator('#company').blur();
  await popup.waitForFunction(() => !document.getElementById('company-note').textContent);
  await set({ delay: 700 });
  await popup.fill('#company', COMPANY);
  await popup.locator('#company').blur();
  await popup.waitForTimeout(100);
  await set({ delay: 0 });
  await popup.fill('#company', 'Nobody else');
  await popup.locator('#company').blur();
  await popup.waitForTimeout(900);
  assert.equal(await popup.innerText('#company-note'), '');
});

test('production: a warning about one company does not outlast it when Google is out of reach', async () => {
  await extension.worker.evaluate(() => chrome.storage.session.clear());
  const popup = await ready('Anything');
  await popup.waitForFunction(() => document.getElementById('company-note').textContent);
  await set({ cut: true });
  await popup.fill('#company', 'Totally Different');
  await popup.locator('#company').blur();
  await popup.waitForFunction(() => !document.getElementById('company-note').textContent, null, { timeout: 3000 });
  await set({ cut: false });
});
