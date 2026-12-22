import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { localDate } from '../src/shared/text.js';
import { expect } from './expect.mjs';
import { CLOSED_PAGE, COMPANY_SITE, GMAIL_LIST, GMAIL_MESSAGE, GMAIL_OTHER, LINKEDIN, openExtension } from './harness.mjs';

let extension;
before(async () => { extension = await openExtension(); });
after(() => extension?.close());
beforeEach(() => extension.worker.evaluate(async () => {
  await chrome.storage.local.clear();
  await chrome.storage.session.clear();
}));

const rows = () => extension.worker.evaluate(async () => (await chrome.storage.local.get('devRows')).devRows ?? []);
const focused = (popup) => popup.evaluate(() => document.activeElement.id);
const badge = (tabUrl) => extension.worker.evaluate(async (url) => {
  const [tab] = await chrome.tabs.query({ url });
  return chrome.action.getBadgeText({ tabId: tab.id });
}, tabUrl);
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
  assert.equal(await focused(popup), 'receipt');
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

test('applying to a job a recruiter wrote about updates its status', async () => {
  const lead = await extension.openPopup(GMAIL_MESSAGE);
  await expect(lead.popup, '#company').toHaveValue('Golub Capital');
  await lead.popup.click('#submit');
  await expect(lead.popup, '#receipt').toHaveText('as Not Yet Applied');
  await extension.worker.evaluate(async () => {
    const { devRows } = await chrome.storage.local.get('devRows');
    await chrome.storage.local.set({ devRows: devRows.map((row) => row.with(1, '2026-01-02')) });
  });

  const { popup } = await extension.openPopup(COMPANY_SITE);
  await expect(popup, '#page-note').toHaveText('may not be');
  await popup.fill('#company', 'Golub Capital');
  await popup.fill('#role', 'Senior Fund Accountant');
  await popup.click('#submit');
  await popup.click('#duplicate-update');
  await expect(popup, '#receipt').toHaveText('Updated');
  assert.match(await popup.innerText('#receipt'), /status/);
  assert.deepEqual((await rows())[0].slice(0, 2), ['Applied', localDate()]);

  // A status that is kept is said, never passed over.
  await lead.popup.fill('#notes', 'Emailed again');
  await lead.popup.click('#submit');
  await lead.popup.click('#duplicate-update');
  await expect(lead.popup, '#receipt').toHaveText('Its status stays “Applied”');
});

test('edits from before a save are not sent with the next one', async () => {
  const { popup } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company').toHaveValue('3 Bridge Networks');
  await popup.selectOption('#tier', 'Tier 1');
  await popup.click('#submit');
  await expect(popup, '#receipt').toHaveText('Logged');
  await extension.worker.evaluate(async () => {
    const { devRows } = await chrome.storage.local.get('devRows');
    await chrome.storage.local.set({ devRows: devRows.map((row) => row.with(4, 'Tier 3')) });
  });
  await popup.fill('#notes', 'Called');
  await popup.click('#submit');
  await popup.click('#duplicate-update');
  await expect(popup, '#receipt').toHaveText('Updated notes.');
  assert.equal((await rows())[0][4], 'Tier 3');
});

test('job postings are marked on the icon, other pages are not', async () => {
  // A page no popup has been opened over, so only the page loading can have marked it.
  const page = await extension.context.newPage();
  const other = 'https://www.linkedin.com/jobs/view/4299999999/';
  await page.goto(other);
  for (let i = 0; i < 40 && await badge(other) !== '+'; i += 1) await page.waitForTimeout(50);
  assert.equal(await badge(other), '+');
  await extension.openPopup(COMPANY_SITE);
  assert.equal(await badge(COMPANY_SITE), '');
});

test('an email that is not from a recruiter can be used anyway', async () => {
  const { popup } = await extension.openPopup(GMAIL_OTHER);
  await expect(popup, '#page-note').toHaveText('does not look like');
  assert.equal(await value(popup, 'recruiter'), '');
  await popup.click('#use-anyway');
  assert.equal(await focused(popup), 'company');
  assert.match(await value(popup, 'recruiter'), /^Jo Kim/);
  assert.equal(await popup.locator('#use-anyway').isVisible(), false);
});

test('settings come into view from anywhere in the form', async () => {
  const { popup } = await extension.openPopup(LINKEDIN);
  await popup.locator('#url').scrollIntoViewIfNeeded();
  await popup.click('#settings-toggle');
  const { top, header } = await popup.evaluate(() => ({
    top: document.getElementById('settings').getBoundingClientRect().top,
    header: document.querySelector('header').getBoundingClientRect().bottom,
  }));
  assert.ok(top >= header, `panel at ${top}, header ends at ${header}`);
});

test('“Undisclosed” is offered again after reopening', async () => {
  const { popup } = await extension.openPopup(GMAIL_LIST);
  await popup.locator('.recruiter').first().click();
  await popup.locator('#undisclosed').waitFor();
  await popup.fill('#company', 'Acme');
  assert.equal(await popup.locator('#undisclosed').isVisible(), false);
  await popup.fill('#company', '');
  await popup.close();
  const again = (await extension.openPopup(GMAIL_LIST)).popup;
  await again.locator('#undisclosed').click();
  assert.equal(await value(again, 'company'), 'Undisclosed');
});

test('a long recruiter list leaves the form in view and marks known recruiters', async () => {
  const lead = await extension.openPopup(GMAIL_MESSAGE);
  await expect(lead.popup, '#company').toHaveValue('Golub Capital');
  await lead.popup.click('#submit');
  await expect(lead.popup, '#receipt').toHaveText('Logged');

  const row = (i) => `<tr class="zA"><td class="yW"><span email="${i ? `r${i}` : 'dana'}@northsidesearch.com" name="Recruiter ${i}">R</span></td>
    <td><span class="bog"><span data-legacy-thread-id="c${i}">Fund Accountant role</span></span><span class="y2"> - My client is hiring</span></td></tr>`;
  const inbox = `<title>Inbox - me@example.com - Gmail</title><table>${Array.from({ length: 11 }, (_, i) => row(i)).join('')}</table>`;
  const { popup } = await extension.openPopup(GMAIL_LIST, inbox);
  await expect(popup, '#recruiter-hint').toHaveText('3 more in this view');
  assert.equal(await popup.locator('.recruiter').count(), 8);
  await expect(popup, '.recruiter >> nth=0').toHaveText('In tracker');
  assert.equal(await popup.locator('.recruiter .badge').count(), 1);
  const { bottom, footer } = await popup.evaluate(() => ({
    bottom: document.getElementById('company').getBoundingClientRect().bottom,
    footer: document.querySelector('footer').getBoundingClientRect().top,
  }));
  assert.ok(bottom <= footer, `company ends at ${bottom}, footer starts at ${footer}`);
});

test('searching Gmail opens the search and closes the popup', async () => {
  const { popup, page } = await extension.openPopup(GMAIL_LIST);
  await popup.locator('#recruiter-search').waitFor();
  const closed = popup.waitForEvent('close');
  await popup.click('#recruiter-search').catch(() => {});
  await closed;
  await page.waitForURL(/#search\//);
});

test('a save that never finished is not called saved or lost', async () => {
  await extension.worker.evaluate((url) => chrome.storage.session.set({
    [`save:${url}`]: { state: 'pending', startedAt: Date.now() - 119_500, tabId: 1, form: { values: { role: 'Kept' }, edited: ['role'] } },
  }), LINKEDIN);
  const { popup } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#submit').toHaveText('Saving…');
  await expect(popup, '#alert').toHaveText('Check your tracker before logging this again');
  assert.equal(await value(popup, 'role'), 'Kept');
});

test('emptying a field and updating empties it in the row', async () => {
  const { popup } = await extension.openPopup(LINKEDIN);
  await popup.fill('#nextSteps', 'Call back');
  await popup.click('#submit');
  await expect(popup, '#receipt').toHaveText('Logged');
  await popup.fill('#nextSteps', '');
  await popup.click('#submit');
  await popup.click('#duplicate-update');
  await expect(popup, '#receipt').toHaveText('Cleared next steps.');
  assert.equal((await rows())[0][11], '');
});

test('keyboard focus is always visible', async () => {
  const { popup } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company').toHaveValue('3 Bridge Networks');
  await popup.locator('#company').focus();
  for (let i = 0; i < 16; i += 1) {
    const [id, outline] = await popup.evaluate(() => {
      const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement);
      return [document.activeElement.id, `${outlineStyle} ${outlineWidth}`];
    });
    if (id) assert.equal(outline, 'solid 2px', id);
    await popup.keyboard.press('Tab');
  }
});

test('typing for each recruiter survives the popup closing', async () => {
  const { popup } = await extension.openPopup(GMAIL_LIST);
  await popup.locator('.recruiter').nth(0).click();
  await popup.fill('#company', 'Golub Capital');
  await popup.locator('.recruiter').nth(1).click();
  await popup.close();
  const again = (await extension.openPopup(GMAIL_LIST)).popup;
  await again.locator('.recruiter[aria-pressed="true"]').waitFor();
  await again.locator('.recruiter').nth(0).click();
  assert.equal(await value(again, 'company'), 'Golub Capital');
});

test('a cut-off save is mentioned on the next page, as an alert', async () => {
  await extension.worker.evaluate((url) => chrome.storage.session.set({
    [`save:${url}`]: { state: 'pending', startedAt: Date.now() - 200_000, tabId: 1, form: { values: { role: 'Kept', company: 'Acme' }, edited: ['role'] } },
  }), LINKEDIN);
  const { popup } = await extension.openPopup(COMPANY_SITE);
  await expect(popup, '#alert').toHaveText('Please check: Kept at Acme. The save did not finish.');
  assert.equal(await popup.locator('#alert').getAttribute('role'), 'alert');
});

test('a worker that stops mid-answer is explained in plain words', async () => {
  const { popup } = await extension.openPopup(LINKEDIN);
  await expect(popup, '#company').toHaveValue('3 Bridge Networks');
  await popup.evaluate(() => { chrome.runtime.sendMessage = async () => { throw new Error('message channel closed'); }; });
  await popup.click('#submit');
  await expect(popup, '#alert').toHaveText('check your tracker before trying again');
});
