import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSignedIn, signIn, signOut } from '../src/background/auth.js';
import { asLiteral, columnLetter, createSheet, sheetsStore } from '../src/background/sheets.js';
import { createTracker } from '../src/background/tracker.js';
import { COLUMNS } from '../src/shared/constants.js';
import { stubChrome, stubFetch } from './chrome-stub.mjs';

const HEADER = COLUMNS.map((column) => column.header);
const JOB = { company: '=HYPERLINK("http://evil")', role: '3-1', url: 'https://x.com/1', dateApplied: '2026-12-22' };

function connected(options) {
  const state = stubChrome(options);
  chrome.storage.sync.data.sheetInfo = { id: 'sheet1' };
  return state;
}

test('page text is stored literally, dates and links are not altered', async () => {
  connected();
  const calls = stubFetch([200, { values: [HEADER] }], [200]);
  await createTracker(sheetsStore).log(JOB);
  const [row] = calls[1].body.values;
  assert.match(calls[1].url, /Applications!A1:append\?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS$/);
  assert.equal(row[HEADER.indexOf('Company')], `'${JOB.company}`);
  assert.equal(row[HEADER.indexOf('Role')], "'3-1");
  assert.equal(row[HEADER.indexOf('URL')], 'https://x.com/1');
  assert.equal(row[HEADER.indexOf('Date Applied')], '2026-12-22');
  assert.equal(asLiteral(''), '');
});

test('the first save creates the tracker', async () => {
  stubChrome();
  const calls = stubFetch([200, { spreadsheetId: 'new1' }], [200]);
  await createTracker(sheetsStore).log(JOB);
  assert.equal(calls[0].body.sheets[0].data[0].rowData[0].values.length, COLUMNS.length);
  assert.equal(calls[0].body.sheets[0].properties.gridProperties.frozenRowCount, 1);
  assert.match(calls[1].url, /\/new1\/values/);
  assert.equal(chrome.storage.sync.data.sheetInfo.id, 'new1');
});

test('update writes only the changed cells', async () => {
  connected();
  const row = HEADER.map(() => '');
  row[2] = 'Acme'; row[3] = 'Analyst';
  const calls = stubFetch([200, { values: [HEADER, row] }], [200]);
  await createTracker(sheetsStore).update({ rowNumber: 2, data: { company: 'Acme', role: 'Analyst', salary: '$1' } });
  assert.deepEqual(calls[1].body.data, [{ range: 'Applications!F2', values: [["'$1"]] }]);
});

test('an expired token is replaced once', async () => {
  const state = connected({ tokens: ['old', 'fresh'] });
  const calls = stubFetch([401], [200, { values: [HEADER] }]);
  await sheetsStore.readRows();
  assert.deepEqual(state.removed, ['old']);
  assert.equal(calls[1].auth, 'Bearer fresh');
});

const FAILURES = [
  ['auth', [[401], [401]]],
  ['auth', [[403, { error: { details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } }]]],
  ['missing', [[404]]],
  ['missing', [[403]]],
  ['layout', [[400, { error: { message: 'Unable to parse range: Applications' } }]]],
  ['offline', [[503]]],
  ['offline', [[429]]],
  ['offline', []],
  ['other', [[400, { error: { message: 'Bad' } }]]],
];
for (const [code, answers] of FAILURES) {
  test(`failure ${JSON.stringify(answers)} is reported as ${code}`, async () => {
    connected({ tokens: ['a', 'b', 'c'] });
    stubFetch(...answers);
    await assert.rejects(sheetsStore.readRows(), { code });
  });
}

test('disconnecting holds until the next sign-in, and keeps the tracker link', async () => {
  const state = connected();
  assert.equal(await isSignedIn(), true);
  await signOut();
  assert.equal(await isSignedIn(), false);
  assert.equal(state.cleared, 1);
  assert.equal(chrome.storage.sync.data.sheetInfo.id, 'sheet1');
  await signIn();
  assert.equal(await isSignedIn(), true);
});

test('a cancelled sign-in says so', async () => {
  stubChrome({ tokens: [] });
  await assert.rejects(signIn(), { code: 'auth', message: /cancelled/ });
});

test('a new tracker replaces the saved link', async () => {
  connected();
  stubFetch([200, { spreadsheetId: 'new2' }]);
  assert.equal((await createSheet()).url, 'https://docs.google.com/spreadsheets/d/new2');
  assert.equal(chrome.storage.sync.data.sheetInfo.id, 'new2');
});

test('column letters', () => {
  assert.deepEqual([0, 25, 26, 52].map(columnLetter), ['A', 'Z', 'AA', 'BA']);
});

test('a save whose answer is lost is looked up before it is called lost', async () => {
  connected();
  const row = ['Applied', '2026-12-22', 'Acme', 'Analyst'];
  // Undefined answers fail like a dropped connection.
  stubFetch(undefined, [200, { values: [HEADER, row] }]);
  await sheetsStore.appendRow(row, 1);
  // A column of the user's own may be filled in by a formula.
  stubFetch(undefined, [200, { values: [HEADER, [...row, '12 days']] }]);
  await sheetsStore.appendRow([...row, null], 1);

  // The same row from an earlier day is not proof that this one landed.
  stubFetch(undefined, [200, { values: [HEADER, row] }]);
  await assert.rejects(sheetsStore.appendRow(row, 2), { code: 'offline' });

  stubFetch(undefined, undefined);
  await assert.rejects(sheetsStore.appendRow(row, 1), { code: 'unsure', message: /may or may not be saved/ });
});

test('an update whose answer is lost is sent once more', async () => {
  connected();
  const calls = stubFetch(undefined, [200]);
  await sheetsStore.writeCells(2, [{ column: 0, value: 'Applied' }]);
  assert.deepEqual(calls[0].body, calls[1].body);
  stubFetch();
  await assert.rejects(sheetsStore.writeCells(2, []), { code: 'unsure' });
  stubFetch([404]);
  await assert.rejects(sheetsStore.writeCells(2, []), { code: 'missing' });
});

test('a server that never answers, or stops halfway, is given up on', async (t) => {
  connected();
  const limits = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => { limits.push(ms); return AbortSignal.abort(); });
  globalThis.fetch = async (_, { signal }) => { signal.throwIfAborted(); return new Promise(() => {}); };
  await assert.rejects(sheetsStore.readRows(), { code: 'offline' });
  assert.deepEqual(limits, [20_000]);
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => { throw new DOMException('stalled', 'TimeoutError'); } });
  await assert.rejects(sheetsStore.readRows(), { code: 'offline', message: /Could not reach/ });
});

test('a sign-in that Google rejects twice is dropped, so the next one is new', async () => {
  const state = connected({ tokens: ['a', 'b'] });
  stubFetch([401], [401]);
  await assert.rejects(sheetsStore.readRows(), { code: 'auth' });
  assert.deepEqual(state.removed, ['a', 'b']);
});

test('a tracker that was not confirmed says there may be a spare one', async () => {
  stubChrome();
  stubFetch(undefined);
  await assert.rejects(createSheet(), { code: 'offline', message: /has two called/ });
  assert.equal(chrome.storage.sync.data.sheetInfo, undefined);
});
