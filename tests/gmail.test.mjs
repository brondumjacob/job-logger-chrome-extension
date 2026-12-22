import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { readGmail } from '../src/page/gmail.js';

const page = (title, body) => parseHTML(`<html><head><title>${title}</title></head><body>${body}</body></html>`).document;

const message = (name, email, body, date = 'Dec 3, 2026, 9:14 AM') => `
  <div class="adn"><span class="gD" email="${email}" name="${name}">${name}</span>
  <span class="g3" title="${date}">Dec 3</span><div class="a3s">${body}</div></div>`;

const row = (name, email, subject, snippet, id) => `
  <tr class="zA"><td class="yW"><span email="${email}" name="${name}">${name}</span></td>
  <td><span class="bog"><span data-legacy-thread-id="${id}">${subject}</span></span><span class="y2"> - ${snippet}</span></td>
  <td class="xW"><span title="Thu, Dec 3, 2026">Dec 3</span></td></tr>`;

const TITLE = 'Fund Accountant - me@example.com - Gmail';
const HEAD = '<h2 class="hP" data-legacy-thread-id="18c0ffee">Fund Accountant role</h2>';

test('an open message is read from the other person, not from me', () => {
  const doc = page(TITLE, HEAD
    + message('Dana Reyes', 'dana@northsidesearch.com', '<p>My client, Golub Capital, is hiring.</p><p>Dana<br>Northside Search</p>')
    + message('Me', 'ME@example.com', 'Sounds good. I am at Acme Partners.'));
  const { view, message: found } = readGmail(doc, 'https://mail.google.com/mail/u/1/#inbox/FMfcg');
  assert.equal(view, 'message');
  assert.equal(found.fields.company, 'Golub Capital');
  assert.equal(found.fields.recruiter, 'Dana Reyes, Northside Search (dana@northsidesearch.com)');
  assert.equal(found.url, 'https://mail.google.com/mail/u/1/#all/18c0ffee');
  assert.equal(found.date, 'Dec 3, 2026, 9:14 AM');
});

test('details from an earlier message by the same person are kept', () => {
  const doc = page(TITLE, HEAD
    + message('Dana Reyes', 'dana@northsidesearch.com', 'Base is $90,000 - $100,000.')
    + message('Dana Reyes', 'dana@northsidesearch.com', 'Any thoughts?'));
  assert.equal(readGmail(doc, 'https://mail.google.com/mail/u/0/').message.fields.salary, '$90,000 - $100,000');
});

test('quoted text is not credited to the sender', () => {
  const doc = page(TITLE, HEAD + message('Dana Reyes', 'dana@northsidesearch.com', 'Following up.<div class="gmail_quote">Pay was $50,000 - $60,000</div>'));
  assert.equal(readGmail(doc, 'https://mail.google.com/mail/').message.fields.salary, '');
});

test('message text never leaves the page', () => {
  const doc = page(TITLE, HEAD + message('Dana Reyes', 'dana@northsidesearch.com', 'Private remark about my health. My client is hiring.'));
  assert.doesNotMatch(JSON.stringify(readGmail(doc, 'https://mail.google.com/mail/')), /Private remark/);
});

test('a thread with only my own messages has nothing to read', () => {
  const doc = page(TITLE, HEAD + message('Me', 'me@example.com', 'Hello'));
  assert.deepEqual(readGmail(doc, 'https://mail.google.com/mail/'), { view: 'message', message: null });
});

test('the list keeps likely recruiters only', () => {
  const doc = page('Inbox (2) - me@example.com - Gmail', `<table>
    ${row('Dana Reyes', 'dana@northsidesearch.com', 'Fund Accountant role', 'My client is hiring', 'a1')}
    ${row('LinkedIn', 'jobalerts-noreply@linkedin.com', 'New jobs for you', '30+ new jobs', 'a2')}
    ${row('Alex', 'alex@gmail.com', 'Dinner', 'Friday?', 'a3')}</table>`);
  const result = readGmail(doc, 'https://mail.google.com/mail/u/0/#inbox');
  assert.equal(result.scanned, 3);
  assert.deepEqual(result.recruiters.map(({ email, url }) => [email, url]), [
    ['dana@northsidesearch.com', 'https://mail.google.com/mail/u/0/#all/a1'],
  ]);
});

test('a long list is cut and says how many are left', () => {
  const rows = Array.from({ length: 11 }, (_, i) => row('Dana', `d${i}@northsidesearch.com`, 'Fund Accountant role', 'My client is hiring', `b${i}`));
  const { recruiters, more } = readGmail(page('Inbox - me@example.com - Gmail', `<table>${rows.join('')}</table>`), 'https://mail.google.com/mail/');
  assert.equal(recruiters.length, 8);
  assert.equal(more, 3);
});

test('an unfamiliar page is an empty list, not a crash', () => {
  assert.deepEqual(readGmail(page('Gmail', ''), 'https://mail.google.com/mail/'), { view: 'list', scanned: 0, recruiters: [], more: 0 });
});

test('every message loses its signature, not only the last', () => {
  const signature = '<p>Dana Reyes<br>Senior Tax Manager<br>Boston, MA</p>';
  const doc = page('Hello - me@example.com - Gmail', '<h2 class="hP">Hello</h2>'
    + message('Dana Reyes', 'dana@northsidesearch.com', `<p>My client is hiring a Fund Accountant in Chicago, IL.</p>${signature}`)
    + message('Dana Reyes', 'dana@northsidesearch.com', `<p>Any thoughts?</p>${signature}`));
  const { role, location } = readGmail(doc, 'https://mail.google.com/mail/').message.fields;
  assert.deepEqual([role, location], ['Fund Accountant', 'Chicago, IL']);
});

test('rows and threads Gmail keeps hidden are not read', () => {
  const doc = page('Inbox - me@example.com - Gmail', `<table>
    ${row('Dana', 'dana@northsidesearch.com', 'Fund Accountant role', 'My client is hiring', 'a1')}
    ${row('Old', 'old@northsidesearch.com', 'Controller role', 'My client is hiring', 'a2')}</table>${HEAD}`);
  const [shown, hidden] = doc.querySelectorAll('tr.zA');
  shown.getClientRects = () => [{}];
  hidden.getClientRects = () => [];
  doc.querySelector('h2.hP').getClientRects = () => [];
  const { view, recruiters } = readGmail(doc, 'https://mail.google.com/mail/');
  assert.deepEqual([view, recruiters.map(({ name }) => name)], ['list', ['Dana']]);
});
