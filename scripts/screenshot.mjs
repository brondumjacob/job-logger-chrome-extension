#!/usr/bin/env node
/** Takes the picture for the homepage and the store: the real popup over a made-up job board. */

import { join } from 'node:path';
import { LINKEDIN, fakeGoogle, openExtension } from '../e2e/harness.mjs';
import { ROOT } from './build.mjs';

const OUTPUT = join(ROOT, 'docs/screenshots/cws-screenshot-1-autofill.png');

const scene = (popup) => `<!DOCTYPE html><style>
  body { margin: 0; font: 15px/1.7 -apple-system, sans-serif; color: #333; }
  .bar { height: 44px; background: #f4f0ee; border-bottom: 1px solid #ddd; }
  main { width: 640px; padding: 48px 40px; }
  h1 { margin: 0; font-size: 28px; color: #111; }
  h2 { margin: 32px 0 4px; font-size: 18px; color: #111; }
  img { position: absolute; top: 60px; right: 40px; width: 400px; border-radius: 10px; box-shadow: 0 12px 40px rgb(0 0 0 / 30%); }
</style><div class="bar"></div><main>
  <h1>Senior Fund Accountant</h1><div>3 Bridge Networks · Boston, MA · Remote</div><div>$150,000/yr + Bonus</div>
  <h2>About the role</h2><p>Join the operations team and own daily NAV calculations and reporting across a range of funds.</p>
  <h2>What you will do</h2><p>Prepare and review NAV calculations.<br>Work with fund administrators on month-end close.<br>Support the annual audit.</p>
</main><img src="data:image/png;base64,${popup}">`;

const extension = await openExtension({ prod: true });
try {
  await fakeGoogle(extension.worker);
  await extension.worker.evaluate(() => { globalThis.google.signedIn = true; });
  const { popup } = await extension.openPopup(LINKEDIN);
  await popup.locator('#role-badge').waitFor();
  const image = (await popup.screenshot()).toString('base64');
  const page = await extension.context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(scene(image));
  await page.screenshot({ path: OUTPUT });
  console.log(`Saved ${OUTPUT}`);
} finally {
  await extension.close();
}
