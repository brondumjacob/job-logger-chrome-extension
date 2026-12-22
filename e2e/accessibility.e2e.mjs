import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { expect } from './expect.mjs';
import {
  COMPANY_SITE, GMAIL_LIST, LINKEDIN, accessibilityProblems, openExtension,
} from './harness.mjs';

let extension;
before(async () => { extension = await openExtension(); });
after(() => extension?.close());

const clean = async (popup, state) => assert.deepEqual(await accessibilityProblems(popup), [], state);

test('every state meets WCAG AA', async () => {
  const posting = await extension.openPopup(LINKEDIN);
  await expect(posting.popup, '#company').toHaveValue('3 Bridge Networks');
  await clean(posting.popup, 'filled');
  await posting.popup.click('#submit');
  await expect(posting.popup, '#receipt').toHaveText('Logged');
  await clean(posting.popup, 'logged');
  await posting.popup.fill('#notes', 'x');
  await posting.popup.click('#submit');
  await posting.popup.locator('#duplicate').waitFor();
  await clean(posting.popup, 'duplicate');

  const list = await extension.openPopup(GMAIL_LIST);
  await list.popup.locator('.recruiter').first().click();
  await clean(list.popup, 'recruiters');

  const other = await extension.openPopup(COMPANY_SITE);
  await expect(other.popup, '#page-note').toHaveText('may not be');
  await other.popup.fill('#company', '');
  await other.popup.click('#submit');
  await other.popup.click('#settings-toggle');
  await clean(other.popup, 'errors and settings');
});

test('everything can be reached and used with the keyboard', async () => {
  const { popup } = await extension.openPopup(COMPANY_SITE);
  await expect(popup, '#page-note').toHaveText('may not be');
  const reached = new Set();
  for (let i = 0; i < 24; i += 1) {
    await popup.keyboard.press('Tab');
    reached.add(await popup.evaluate(() => document.activeElement.id));
  }
  for (const id of ['settings-toggle', 'company', 'recruiter', 'notes', 'url', 'submit']) assert.ok(reached.has(id), id);
  await popup.focus('#settings-toggle');
  await popup.keyboard.press('Enter');
  assert.equal(await popup.getAttribute('#settings-toggle', 'aria-expanded'), 'true');
});
