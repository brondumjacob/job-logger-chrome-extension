import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runSave } from '../src/background/saves.js';
import { stubChrome } from './chrome-stub.mjs';

const FROM = { key: 'save:https://x.com', tabId: 1, form: { values: { company: 'Acme' }, edited: [] } };
const kept = () => chrome.storage.session.data[FROM.key];

test('the outcome is kept for a popup that closed', async () => {
  const state = stubChrome();
  await runSave(FROM, async () => {
    assert.equal(kept().state, 'pending');
    return { logged: true };
  });
  assert.deepEqual(kept(), { form: FROM.form, state: 'done', result: { logged: true } });
  assert.deepEqual(state.badges, []);
});

test('a failure keeps the form and marks the icon', async () => {
  const state = stubChrome();
  const failure = Object.assign(new Error('No connection.'), { code: 'offline' });
  await assert.rejects(runSave(FROM, async () => { throw failure; }), failure);
  assert.deepEqual(kept(), { form: FROM.form, state: 'failed', code: 'offline', error: 'No connection.' });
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
