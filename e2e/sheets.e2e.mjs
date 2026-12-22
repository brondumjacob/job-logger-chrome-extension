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

const google = () => extension.worker.evaluate(() => globalThis.google);

test('production: sign in, save, lose the tracker, recover, disconnect', async () => {
  const { popup, errors } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company').toHaveValue('3 Bridge Networks');
  assert.equal(await popup.locator('#dev').isVisible(), false);

  await popup.click('#submit');
  await expect(popup, '#alert').toHaveText('Sign in with Google');
  await popup.click('#google');
  await popup.locator('#sign-in').waitFor({ state: 'hidden' });

  await popup.click('#submit');
  await expect(popup, '#receipt').toHaveText('Logged');
  assert.equal(await popup.locator('#receipt-link').getAttribute('href'), 'https://docs.google.com/spreadsheets/d/sheet1');
  assert.equal((await google()).rows[1][2], '3 Bridge Networks');

  await extension.worker.evaluate(() => { globalThis.google.missing = true; });
  await popup.fill('#role', 'Controller');
  await popup.click('#submit');
  await expect(popup, '#alert').toHaveText('could not be opened');
  await popup.click('#alert-action');
  await expect(popup, '#receipt').toHaveText('Logged Controller');
  assert.equal((await google()).created, 2);

  await popup.click('#settings-toggle');
  await popup.click('#disconnect');
  await expect(popup, '#account').toHaveText('Disconnected');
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
  await popup.click('#google');
  await expect(popup, '#company-note').toHaveText(COMPANY);
});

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
  const back = (await extension.openPopup(LINKEDIN)).popup;
  await expect(back, '#role').toHaveValue('Moved On');
});

test('production: the recruiter list does not wait for Google', async () => {
  await set({ delay: 1500 });
  const { popup } = await extension.openPopup(GMAIL_LIST);
  await popup.locator('.recruiter').first().waitFor({ timeout: 1200 });
  await set({ delay: 0 });
});
