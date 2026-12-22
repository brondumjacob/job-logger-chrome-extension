import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stubChrome } from './chrome-stub.mjs';

test('the worker answers its own popup and nobody else', async () => {
  stubChrome();
  let listen;
  Object.assign(chrome, {
    runtime: { id: 'me', onMessage: { addListener: (listener) => { listen = listener; } } },
    tabs: { onUpdated: { addListener: () => {} } },
  });
  globalThis.DEV_MODE = true;
  await import('../src/background/background.js');

  const send = (message, id = 'me') => new Promise((resolve) => {
    if (!listen(message, { id }, resolve)) resolve('ignored');
  });
  assert.equal((await send({ type: 'STATUS' })).ok, true);
  assert.equal(await send({ type: 'STATUS' }, 'someone-else'), 'ignored');
  assert.equal(await send({ type: 'constructor' }), 'ignored');
  const failed = await send({ type: 'LOG', data: { company: 'Acme' }, from: { key: 'save:x', tabId: 1, form: {} } });
  assert.deepEqual([failed.ok, failed.code], [false, 'other']);
});
