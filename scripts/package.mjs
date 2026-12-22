#!/usr/bin/env node
/**
 * Builds production into a temporary folder and zips it for the Chrome Web
 * Store. The store rejects a manifest "key", which only pins the local ID.
 */

import { execFileSync } from 'node:child_process';
import { chmod, copyFile, mkdtemp, readFile, readdir, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { ROOT, buildExtension } from './build.mjs';

const OUTPUT = join(ROOT, 'job-application-logger-cws.zip');
const work = await mkdtemp(join(tmpdir(), 'job-logger-'));

/** The same source gives the same zip, so a package can be checked against its commit. */
async function filesMadeAlike(folder) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  const paths = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort();
  const date = new Date('2026-01-01T00:00:00Z');
  await Promise.all(paths.flatMap((path) => [utimes(path, date, date), chmod(path, 0o644)]));
  return paths.map((path) => relative(folder, path));
}

function withoutKey(manifest) {
  const { key: _localOnly, ...rest } = manifest;
  return rest;
}

try {
  const outdir = join(work, 'extension');
  const { version } = await buildExtension({ prod: true, outdir, editManifest: withoutKey });
  const background = await readFile(join(outdir, 'background.js'), 'utf8');
  if (!background.includes('sheets.googleapis.com') || background.includes('devRows')) {
    throw new Error('This is not a production build. Nothing was packaged.');
  }
  const zip = join(work, 'package.zip');
  execFileSync('zip', ['-q', '-X', zip, ...await filesMadeAlike(outdir)], { cwd: outdir, env: { ...process.env, TZ: 'UTC' } });
  await copyFile(zip, OUTPUT);
  console.log(`Packaged ${version}: ${OUTPUT}`);
} finally {
  await rm(work, { recursive: true, force: true });
}
