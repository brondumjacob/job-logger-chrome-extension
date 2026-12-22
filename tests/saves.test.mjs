import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runSave } from '../src/background/saves.js';
import { refreshBadge, unseenProblems } from '../src/shared/badge.js';
import { stubChrome } from './chrome-stub.mjs';

const FROM = { key: 'save:https://x.com', tabId: 1, form: { values: { company: 'Acme' }, edited: [] } };
const kept = () => chrome.storage.session.data[FROM.key];

test('the outcome is kept for a popup that closed', async () => {
  const state = stubChrome();
  await runSave(FROM, async () => {
    assert.equal(kept().state, 'pending');
    return { logged: true };
  });
  assert.deepEqual(kept(), { form: FROM.form, tabId: 1, state: 'done', result: { logged: true } });
  assert.deepEqual(state.badges, []);
});

test('a failure keeps the form and marks the icon', async () => {
  const state = stubChrome();
  const failure = Object.assign(new Error('No connection.'), { code: 'offline' });
  await assert.rejects(runSave(FROM, async () => { throw failure; }), failure);
  assert.deepEqual(kept(), { form: FROM.form, tabId: 1, state: 'failed', code: 'offline', error: 'No connection.' });
  assert.deepEqual(state.badges, ['!']);
});

test('a duplicate found after closing marks the icon', async () => {
  const state = stubChrome();
  await runSave(FROM, async () => ({ duplicate: { rowNumber: 2 } }));
  assert.deepEqual(state.badges, ['!']);
});

test('saves run one at a time, and a failure does not block the next', async () => {
  stubChrome();
  const order = [];
  const step = (name, fail) => async () => {
    order.push(`${name} starts`);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    order.push(`${name} ends`);
    if (fail) throw new Error(name);
    return {};
  };
  await Promise.allSettled([runSave(FROM, step('a', true)), runSave({ ...FROM, key: 'save:b' }, step('b'))]);
  assert.deepEqual(order, ['a starts', 'a ends', 'b starts', 'b ends']);
});

test('the icon keeps its warning when the tab moves to another posting', async () => {
  const posting = 'https://www.linkedin.com/jobs/view/2/';
  const state = stubChrome();
  await refreshBadge(1, posting);
  await assert.rejects(runSave(FROM, async () => { throw new Error('Full.'); }));
  await refreshBadge(1, posting);
  await refreshBadge(2, posting);
  await refreshBadge(2, 'https://example.com/');
  assert.deepEqual(state.badges, ['+', '!', '!', '+', '']);
  assert.deepEqual((await unseenProblems()).map(({ url, error }) => [url, error]), [['https://x.com', 'Full.']]);
});

test('a closed tab does not break anything', async () => {
  stubChrome();
  chrome.action.setBadgeText = async () => { throw new Error('No tab with id: 1.'); };
  await refreshBadge(1, 'https://example.com/');
});

test('a save that was cut off needs attention, one still under way does not', async () => {
  stubChrome();
  const pending = (ago) => ({ state: 'pending', startedAt: Date.now() - ago, tabId: 1, form: {} });
  await chrome.storage.session.set({ 'save:old': pending(200_000), 'save:now': pending(1000) });
  assert.deepEqual((await unseenProblems()).map(({ url }) => url), ['old']);
});
