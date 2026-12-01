// Usage: npm run render -- [reformId|base] [--views=iso,top,room:cocina,iso@1.2] [--rooms] [--compare] [--cut=1.2] [--size=1600x1000]
// A view may carry its own cutaway height: 'iso@1.3' renders walls clipped at 1.3m.
// Headless 3D screenshots → out/<id>/3d-<view>.png
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { loadVariant, OUT_DIR, parseArgs, ROOT } from '../src/node/load';

const { flags, pos } = parseArgs();
const id = pos[0] ?? 'base';
const v = await loadVariant(id); // validates the reform before starting a browser
let views = typeof flags.views === 'string' ? flags.views.split(',') : ['top', 'iso@1.3', 'iso-nw'];
if (flags.rooms) views = [...views, ...v.model.rooms.filter(r => r.type !== 'balcony').map(r => `room:${r.id}`)];
const [w, h] = (typeof flags.size === 'string' ? flags.size : '1600x1000').split('x').map(Number);

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
await server.listen();
const url = server.resolvedUrls!.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const dir = join(OUT_DIR, id);
mkdirSync(dir, { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: w * (flags.compare ? 2 : 1), height: h } });
  page.on('pageerror', e => console.error('page error:', e.message));
  for (const spec of views) {
    const [view, viewCut] = spec.split('@');
    const cut = typeof flags.cut === 'string' ? flags.cut : viewCut;
    const q = new URLSearchParams({ reform: id, view, shot: '1' });
    if (flags.compare) q.set('compare', '1');
    if (cut) q.set('cut', cut);
    if (view.startsWith('room:')) { q.set('labels', '0'); q.set('diff', '0'); }
    await page.goto(`${url}viewer.html?${q}`);
    await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 60_000 });
    const err = await page.evaluate(() => window.__error);
    if (err) throw new Error(err);
    await page.waitForTimeout(150);
    const file = join(dir, `3d-${view.replace(':', '-')}${cut ? '-cut' : ''}${flags.compare ? '-compare' : ''}.png`);
    await page.screenshot({ path: file });
    console.log(`wrote ${file}`);
  }
} finally {
  await browser.close();
  await server.close();
}
