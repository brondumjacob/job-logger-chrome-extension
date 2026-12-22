import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { expect } from './expect.mjs';
import { CLOSED_PAGE, COMPANY_SITE, GMAIL_LIST, GMAIL_MESSAGE, LINKEDIN, openExtension } from './harness.mjs';

let extension;
before(async () => { extension = await openExtension(); });
after(() => extension?.close());
beforeEach(() => extension.worker.evaluate(async () => {
  await chrome.storage.local.clear();
  await chrome.storage.session.clear();
}));

const rows = () => extension.worker.evaluate(async () => (await chrome.storage.local.get('devRows')).devRows ?? []);
const value = (popup, id) => popup.locator(`#${id}`).inputValue();

test('a LinkedIn posting is filled in and logged once', async () => {
  const { popup, errors } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company').toHaveValue('3 Bridge Networks');
  assert.equal(await value(popup, 'role'), 'Senior Fund Accountant');
  assert.equal(await value(popup, 'source'), 'LinkedIn');
  assert.equal(await value(popup, 'url'), LINKEDIN);
  await popup.click('#submit');
  await expect(popup, '#receipt').toHaveText('Logged Senior Fund Accountant at 3 Bridge Networks as Applied.');
  assert.equal(await popup.locator('#submit').isDisabled(), true);
  await popup.locator('#role').press('Enter');
  await popup.waitForTimeout(200);
  assert.equal((await rows()).length, 1);
  assert.deepEqual(errors, []);
});

test('a duplicate can be updated, logged again or left alone', async () => {
  const first = await extension.openPopup(LINKEDIN);
  await expect(first.popup, '#company').toHaveValue('3 Bridge Networks');
  await first.popup.click('#submit');
  await expect(first.popup, '#receipt').toHaveText('Logged');

  const { popup } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company-note').toHaveText('Already in your tracker');
  await popup.fill('#notes', 'Spoke to HR');
  await popup.click('#submit');
  await popup.locator('#duplicate').waitFor();
  await popup.keyboard.press('Escape');
  assert.equal(await popup.evaluate(() => document.activeElement.id), 'submit');
  assert.equal((await rows()).length, 1);

  await popup.click('#submit');
  await popup.click('#duplicate-update');
  await expect(popup, '#receipt').toHaveText('Updated notes.');
  assert.equal((await rows()).length, 1);

  await popup.fill('#notes', 'Second round');
  await popup.click('#submit');
  await popup.click('#duplicate-new');
  await expect(popup, '#receipt').toHaveText('Logged');
  assert.equal((await rows()).length, 2);
});

test('missing fields are named next to the field', async () => {
  const { popup } = await extension.openPopup(COMPANY_SITE);
  await expect(popup, '#page-note').toHaveText('may not be a job posting');
  await popup.fill('#company', '');
  await popup.click('#submit');
  await expect(popup, '#company-error').toHaveText('Add the company.');
  assert.equal(await popup.evaluate(() => document.activeElement.id), 'company');
  assert.equal((await rows()).length, 0);
});

test('typing survives the popup closing', async () => {
  const { popup } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company').toHaveValue('3 Bridge Networks');
  await popup.fill('#company', 'My spelling');
  await popup.close();
  const again = await extension.openPopup(LINKEDIN);
  await expect(again.popup, '#role').toHaveValue('Senior Fund Accountant');
  assert.equal(await value(again.popup, 'company'), 'My spelling');
});

test('a page that cannot be read says so and still works', async () => {
  const { popup } = await extension.openPopup(CLOSED_PAGE);
  await expect(popup, '#page-note').toHaveText('could not be read');
  await popup.fill('#company', 'Acme');
  await popup.fill('#role', 'Analyst');
  await popup.click('#submit');
  await expect(popup, '#receipt').toHaveText('Logged Analyst at Acme as Applied.');
});

test('an open recruiter email fills the form and is recognised next time', async () => {
  const { popup } = await extension.openPopup(GMAIL_MESSAGE);
  await expect(popup, '#company').toHaveValue('Golub Capital');
  assert.equal(await value(popup, 'role'), 'Senior Fund Accountant');
  assert.equal(await value(popup, 'recruiter'), 'Dana Reyes, Northside Search (dana@northsidesearch.com)');
  assert.equal(await value(popup, 'status'), 'Not Yet Applied');
  assert.equal(await value(popup, 'source'), 'Recruiter');
  assert.equal(await value(popup, 'notes'), 'Email: Senior Fund Accountant opportunity (Dec 3, 2026)');
  assert.equal(await value(popup, 'url'), 'https://mail.google.com/mail/u/1/#all/18c0ffee');
  await popup.click('#submit');
  await expect(popup, '#receipt').toHaveText('Logged');

  const again = await extension.openPopup(GMAIL_MESSAGE);
  await expect(again.popup, '#page-note').toHaveText('Dana Reyes is already in your tracker for Senior Fund Accountant at Golub Capital');
});

test('the inbox lists recruiters; choosing one fills the form', async () => {
  const { popup } = await extension.openPopup(GMAIL_LIST);
  await popup.locator('.recruiter').first().waitFor();
  assert.deepEqual(await popup.locator('.recruiter-name').allTextContents(), ['Dana Reyes', 'Priya Shah']);
  await popup.locator('.recruiter').nth(1).click();
  assert.equal(await value(popup, 'recruiter'), 'Priya Shah');
  await popup.locator('.recruiter').nth(0).click();
  assert.equal(await value(popup, 'recruiter'), 'Dana Reyes, Northsidesearch (dana@northsidesearch.com)');
  assert.equal(await value(popup, 'company'), '');
  await popup.click('#undisclosed');
  assert.equal(await value(popup, 'company'), 'Undisclosed');
  await popup.click('#submit');
  await expect(popup, '#receipt').toHaveText('Logged Senior Fund Accountant at Undisclosed as Not Yet Applied.');
});

test('switching recruiters never mixes what was typed for each', async () => {
  const { popup } = await extension.openPopup(GMAIL_LIST);
  const recruiter = popup.locator('.recruiter');
  await recruiter.nth(0).click();
  await popup.fill('#company', 'Golub Capital');
  await popup.fill('#notes', 'Dana said 110k');
  await recruiter.nth(1).click();
  assert.equal(await value(popup, 'company'), '');
  assert.match(await value(popup, 'notes'), /^Email: Controller role/);
  await recruiter.nth(0).click();
  assert.equal(await value(popup, 'company'), 'Golub Capital');
  assert.equal(await value(popup, 'notes'), 'Dana said 110k');
  await popup.close();

  const again = await extension.openPopup(GMAIL_LIST);
  await again.popup.locator('.recruiter[aria-pressed="true"]').waitFor();
  assert.equal(await value(again.popup, 'company'), 'Golub Capital');
  assert.match(await value(again.popup, 'recruiter'), /^Dana Reyes/);
});
