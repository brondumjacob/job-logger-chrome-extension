import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { expect } from './expect.mjs';
import { LINKEDIN, fakeGoogle, openExtension } from './harness.mjs';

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
