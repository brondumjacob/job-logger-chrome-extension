import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));

// A new permission turns the extension off for current users until they accept it,
// and a missing one breaks it: the browser tests are given extra hosts, so they would not notice.
test('the shipped extension asks for exactly these permissions', () => {
  assert.deepEqual(manifest.permissions.toSorted(), ['activeTab', 'identity', 'scripting', 'storage']);
  assert.deepEqual(manifest.oauth2.scopes, ['https://www.googleapis.com/auth/drive.file']);
  assert.equal(manifest.host_permissions.length, 8);
  assert.ok(manifest.host_permissions.includes('https://sheets.googleapis.com/*'));
  assert.ok(!manifest.host_permissions.some((host) => /mail\.google|<all_urls>|\*:\/\//.test(host)));
  assert.equal(manifest.content_scripts, undefined);
});
