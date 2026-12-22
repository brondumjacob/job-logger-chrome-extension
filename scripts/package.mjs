#!/usr/bin/env node
/**
 * Builds production into a temporary folder and zips it for the Chrome Web
 * Store. The store rejects a manifest "key", which only pins the local ID.
 */

import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, buildExtension } from './build.mjs';

const OUTPUT = join(ROOT, 'job-application-logger-cws.zip');
const work = await mkdtemp(join(tmpdir(), 'job-logger-'));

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
  execFileSync('zip', ['-q', '-r', '-X', zip, '.'], { cwd: outdir });
  await copyFile(zip, OUTPUT);
  console.log(`Packaged ${version}: ${OUTPUT}`);
} finally {
  await rm(work, { recursive: true, force: true });
}
