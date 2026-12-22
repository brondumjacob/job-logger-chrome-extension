import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { localStore } from '../src/background/local-store.js';
import { createTracker } from '../src/background/tracker.js';
import { COLUMNS } from '../src/shared/constants.js';
import { localDate } from '../src/shared/text.js';
import { stubChrome } from './chrome-stub.mjs';

const JOB = { company: 'Golub Capital', role: 'Fund Accountant', recruiter: 'Dana Reyes, Northside (dana@northside.com)', salary: '$90,000' };
const tracker = createTracker(localStore);
const read = async (rowNumber = 2) => {
  const rows = await localStore.readRows();
  return Object.fromEntries(COLUMNS.map(({ key }, i) => [key, rows[rowNumber - 1]?.[i]]));
};

beforeEach(() => stubChrome());

test('logging fills defaults and keeps every field', async () => {
  await tracker.log({ ...JOB, notes: 'one\ntwo' });
  assert.deepEqual(await read(), {
    status: 'Applied', dateApplied: localDate(), tier: 'Tier 2', location: '', workArrangement: '', source: '',
    keyDetails: '', nextSteps: '', url: '', notes: 'one\ntwo', ...JOB,
  });
});

test('a job without a company or role is refused', async () => {
  await assert.rejects(tracker.log({ company: ' ', role: 'x' }), /company and a role/);
});

test('matches ignore case, spacing and Inc., and prefer the exact role', async () => {
  await tracker.log({ ...JOB, role: 'Controller' });
  await tracker.log(JOB);
  const { exact, sameCompany } = await tracker.findMatches({ company: ' golub  capital, Inc.', role: 'fund accountant' });
  assert.equal(exact.rowNumber, 3);
  assert.deepEqual(sameCompany.map((entry) => entry.role), ['Controller']);
  assert.deepEqual(await tracker.findMatches({ company: '', role: 'x' }), { exact: null, sameCompany: [] });
});

test('a role is needed before anything counts as an exact match', async () => {
  await tracker.log(JOB);
  const { exact, sameCompany } = await tracker.findMatches({ company: 'Golub Capital', role: '' });
  assert.equal(exact, null);
  assert.equal(sameCompany.length, 1);
});

test('recruiters are found by address', async () => {
  await tracker.log(JOB);
  const found = await tracker.findRecruiters(['DANA@northside.com', 'ana@northside.com', '']);
  assert.equal(found['DANA@northside.com'].length, 1);
  assert.equal(found['ana@northside.com'].length, 0);
  assert.equal(found[''].length, 0);
});

test('update fills blanks, saves edits and leaves the rest', async () => {
  await tracker.log({ ...JOB, status: 'Interviewing', dateApplied: '2026-01-02', notes: 'first' });
  const { updated, status } = await tracker.update({
    rowNumber: 2,
    data: { ...JOB, status: 'Applied', tier: 'Tier 1', salary: '$1', location: 'Chicago, IL', notes: 'second', dateApplied: '2026-12-22', nextSteps: '' },
    touched: ['tier', 'notes', 'nextSteps'],
  });
  assert.equal(status, 'Interviewing');
  assert.deepEqual(updated.sort(), ['location', 'notes', 'tier']);
  const row = await read();
  assert.equal(row.status, 'Interviewing');
  assert.equal(row.dateApplied, '2026-01-02');
  assert.equal(row.salary, '$90,000');
  assert.equal(row.notes, 'first\nsecond');
  assert.equal(row.tier, 'Tier 1');
});

test('a second recruiter is noted, once, without replacing the first', async () => {
  await tracker.log(JOB);
  const request = { rowNumber: 2, data: { ...JOB, recruiter: 'Lee Park (lee@other.com)', url: 'https://mail.google.com/x' } };
  await tracker.update(request);
  await tracker.update(request);
  const row = await read();
  assert.equal(row.recruiter, JOB.recruiter);
  assert.equal(row.notes, 'Also contacted by Lee Park (lee@other.com) (https://mail.google.com/x)');
});

test('update refuses a row that is no longer the same job', async () => {
  await tracker.log(JOB);
  await assert.rejects(tracker.update({ rowNumber: 2, data: { ...JOB, role: 'Other' } }), { code: 'changed' });
  await assert.rejects(tracker.update({ rowNumber: 9, data: JOB }), { code: 'changed' });
});

test('moved and added columns are followed; missing ones are refused', async () => {
  const header = ['My column', ...COLUMNS.map((column) => column.header).reverse()];
  const appended = [];
  const store = { readRows: async () => [header], appendRow: async (row) => appended.push(row) };
  await createTracker(store).log(JOB);
  assert.equal(appended[0][0], null);
  assert.equal(appended[0][header.indexOf('Company')], 'Golub Capital');
  await assert.rejects(createTracker({ readRows: async () => [['Company']] }).log(JOB), { code: 'layout' });
  await assert.rejects(createTracker({ readRows: async () => [] }).log(JOB), { code: 'layout' });
});

test('applying to a lead moves its status and date on', async () => {
  await tracker.log({ ...JOB, status: 'Not Yet Applied', dateApplied: '2026-12-01' });
  const { updated, status } = await tracker.update({ rowNumber: 2, data: { ...JOB, status: 'Applied', dateApplied: '2026-12-22' } });
  assert.deepEqual(updated, ['status', 'dateApplied']);
  assert.equal(status, 'Applied');
  const row = await read();
  assert.deepEqual([row.status, row.dateApplied], ['Applied', '2026-12-22']);
  // A later recruiter email about the same job must not move it back.
  const later = await tracker.update({ rowNumber: 2, data: { ...JOB, status: 'Not Yet Applied' } });
  assert.deepEqual(later, { updated: [], status: 'Applied' });
});

test('notes read from the page fill a blank, but are not added to notes', async () => {
  await tracker.log(JOB);
  const update = (notes) => tracker.update({ rowNumber: 2, data: { ...JOB, notes } });
  await update('Email: Fund Accountant');
  await update('Email: another');
  assert.equal((await read()).notes, 'Email: Fund Accountant');
});

test('two recruiters who hide their client are two jobs', async () => {
  const hidden = { ...JOB, company: 'Undisclosed' };
  await tracker.log(hidden);
  const other = await tracker.findMatches({ ...hidden, recruiter: 'Lee Park (lee@other.com)' });
  assert.deepEqual(other, { exact: null, sameCompany: [] });
  assert.equal((await tracker.findMatches(hidden)).exact.rowNumber, 2);
});

test('a blank first column is refused, because Google would shift the row', async () => {
  const store = { readRows: async () => [['', ...COLUMNS.map((column) => column.header)]], appendRow: assert.fail };
  await assert.rejects(createTracker(store).log(JOB), { code: 'layout', message: /Column A/ });
});

test('spellings of one company and role are one job', async () => {
  const same = [
    [{ company: 'O’Hare Partners', role: 'Sr. Accountant' }, { company: "O'Hare Partners", role: 'Senior Accountant' }],
    [{ company: 'Acme Corporation', role: 'Accountant – Funds' }, { company: 'Acme', role: 'Accountant - Funds' }],
    [{ company: 'Smith & Co.', role: 'R&D Analyst' }, { company: 'Smith', role: 'R and D Analyst' }],
    [{ company: 'Société Générale', role: 'Analyst' }, { company: 'Societe Generale', role: 'analyst' }],
  ];
  for (const [logged, target] of same) {
    stubChrome();
    await tracker.log(logged);
    assert.ok((await tracker.findMatches(target)).exact, JSON.stringify(target));
  }
});

test('different jobs stay different', async () => {
  await tracker.log({ company: 'Acme', role: 'C++ Developer' });
  for (const target of [{ company: 'Acme', role: 'C# Developer' }, { company: 'Acme Capital', role: 'C++ Developer' }, { company: 'Co', role: 'C++ Developer' }]) {
    assert.equal((await tracker.findMatches(target)).exact, null, JSON.stringify(target));
  }
});

test('a typed note is added unless that whole line is already there', async () => {
  await tracker.log({ ...JOB, notes: 'No offer yet' });
  const note = (notes) => tracker.update({ rowNumber: 2, data: { ...JOB, notes }, touched: ['notes'] });
  await note('offer');
  await note('offer');
  assert.equal((await read()).notes, 'No offer yet\noffer');
});

test('a field the user emptied is emptied in the row', async () => {
  await tracker.log({ ...JOB, location: 'Chicago, IL' });
  const { updated } = await tracker.update({ rowNumber: 2, data: { ...JOB, salary: '', location: '' }, touched: ['salary'] });
  assert.deepEqual(updated, ['salary']);
  const row = await read();
  assert.deepEqual([row.salary, row.location], ['', 'Chicago, IL']);
});

test('of several rows for one job, the newest is offered', async () => {
  await tracker.log(JOB);
  await tracker.log(JOB);
  assert.equal((await tracker.findMatches(JOB)).exact.rowNumber, 3);
});
