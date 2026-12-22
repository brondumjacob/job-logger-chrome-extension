#!/usr/bin/env node
/**
 * Builds the extension.
 *   node scripts/build.mjs          dist/       rows kept in local storage, no sign-in
 *   node scripts/build.mjs --prod   dist/       Google Sheets
 */

import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

export const ROOT = join(import.meta.dirname, '..');
const readJson = async (path) => JSON.parse(await readFile(join(ROOT, path), 'utf8'));

/** executeScript returns a file's last expression, so each page script ends with its result. */
const PAGE_SCRIPT = { format: 'iife', globalName: 'jobLoggerResult', footer: { js: 'jobLoggerResult.default;' } };

export async function buildExtension({ prod = false, outdir = join(ROOT, 'dist'), editManifest = (m) => m } = {}) {
  const [manifest, { version }] = await Promise.all([readJson('manifest.json'), readJson('package.json')]);
  if (manifest.version !== version) {
    throw new Error(`Versions differ: manifest.json ${manifest.version}, package.json ${version}`);
  }
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });

  const shared = {
    bundle: true,
    outdir,
    target: `chrome${manifest.minimum_chrome_version}`,
    define: { DEV_MODE: String(!prod) },
    minifySyntax: true,
    logLevel: 'warning',
  };
  await Promise.all([
    build({ ...shared, format: 'esm', entryPoints: { background: join(ROOT, 'src/background/background.js') } }),
    build({ ...shared, format: 'iife', entryPoints: { popup: join(ROOT, 'src/popup/popup.js') } }),
    build({
      ...shared,
      ...PAGE_SCRIPT,
      entryPoints: {
        'read-posting': join(ROOT, 'src/page/read-posting.js'),
        'read-gmail': join(ROOT, 'src/page/read-gmail.js'),
      },
    }),
    cp(join(ROOT, 'src/popup/popup.html'), join(outdir, 'popup.html')),
    cp(join(ROOT, 'src/popup/popup.css'), join(outdir, 'popup.css')),
    cp(join(ROOT, 'public/icons'), join(outdir, 'icons'), {
      recursive: true,
      filter: (path) => !path.endsWith('.DS_Store'),
    }),
    writeFile(join(outdir, 'manifest.json'), `${JSON.stringify(editManifest(manifest), null, 2)}\n`),
  ]);
  return { outdir, version };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prod = process.argv.includes('--prod');
  const { version } = await buildExtension({ prod });
  console.log(`Built ${prod ? 'production' : 'development'} ${version} in dist/`);
}
