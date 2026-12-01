// Usage: npm run test:editor [-- --shots]
// Drives the web editor in headless Chromium: modes, placing/dragging furniture, walls, doors, undo,
// template forking, export/import and persistence. Screenshots → out/editor/ with --shots.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';
import { OUT_DIR, parseArgs, ROOT } from '../src/node/load';

const { flags } = parseArgs();
const OUT = join(OUT_DIR, 'editor');
mkdirSync(OUT, { recursive: true });
const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0 } });
await server.listen();
const url = server.resolvedUrls!.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors: string[] = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('dialog', d => d.accept());

const ed = <T>(f: string): Promise<T> => page.evaluate(`(() => { const e = window.editor; return ${f}; })()`) as Promise<T>;
const shot = async (name: string) => { if (flags.shots) await page.screenshot({ path: join(OUT, `${name}.png`) }); };
/** Screen position of a plan point at height h. */
const scr = (x: number, y: number, h = 0) => page.evaluate(([x, y, h]) => {
  const st = (window as any).editor.stage;
  const v = new st.camera.position.constructor(x, h, y).project(st.camera);
  const r = st.renderer.domElement.getBoundingClientRect();
  return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height] as [number, number];
}, [x, y, h]);
async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 5 });
  await page.mouse.move(...to, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}
const step = (s: string) => console.log(`✓ ${s}`);

try {
  await page.goto(url);
  await page.waitForTimeout(1200);
  await shot('01-help');
  await page.locator('dialog button.primary').click();
  assert.match(await ed<string>('e.doc'), /^des:/, 'first visit opens a personal design');
  assert.ok((await ed<number>('e.model.furniture.length')) > 30, 'personal design starts furnished');
  step('first visit → personal furnished design');
  await shot('02-view');

  // ── Furnish: place, drag, undo
  await page.click('#modes button[data-mode=furnish]');
  await page.click('[data-cam=top]');
  await page.waitForTimeout(500);
  const n0 = await ed<number>('e.model.furniture.length');
  await page.click('[data-cat="Salón"]');
  await page.click('[data-type=armchair]');
  const p = await scr(12.0, 4.7);
  await page.mouse.move(p[0], p[1]);
  await page.mouse.move(p[0] + 1, p[1] + 1);
  await page.waitForTimeout(150);
  await shot('03-ghost');
  await page.mouse.click(p[0] + 1, p[1] + 1);
  await page.waitForTimeout(300);
  assert.equal(await ed<number>('e.model.furniture.length'), n0 + 1, 'armchair placed');
  assert.equal(await ed<string>('e.sel?.kind'), 'furniture', 'placed item selected');
  step('place furniture from catalog');

  const before = await ed<[number, number]>(`e.model.furniture.find(f => f.id === 'dorm1-bed').pos`);
  await drag(page, await scr(3.74, 2.6, 0.5), await scr(3.2, 3.4, 0.5));
  const after = await ed<[number, number]>(`e.model.furniture.find(f => f.id === 'dorm1-bed').pos`);
  assert.notDeepEqual(after, before, 'bed moved');
  await page.keyboard.press('r');
  await page.waitForTimeout(200);
  assert.equal(await ed<number>(`e.model.furniture.find(f => f.id === 'dorm1-bed').rot`), 180, 'R rotates 90°');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  assert.deepEqual(await ed(`e.model.furniture.find(f => f.id === 'dorm1-bed').pos`), before, 'undo restores');
  step('drag, rotate, undo');
  await shot('04-furnish');

  // ── Build: drag wall, rooms follow; add door; draw wall
  await page.click('#modes button[data-mode=build]');
  await page.waitForTimeout(400);
  const area0 = await ed<number>(`(() => { const r = e.model.rooms.find(r => r.id === 'dorm1'); let a = 0; const p = r.polygon; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a / 2); })()`);
  await drag(page, await scr(4.79, 3.0, 0.6), await scr(5.39, 3.0, 0.6));
  const wall = await ed<{ a: number[] }>(`e.model.walls.find(w => w.id === 'w-dorm1-dorm2')`);
  assert.ok(Math.abs(wall.a[0] - 5.39) < 0.06, `wall moved (${wall.a[0]})`);
  const area1 = await ed<number>(`(() => { const r = e.model.rooms.find(r => r.id === 'dorm1'); let a = 0; const p = r.polygon; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(a / 2); })()`);
  assert.ok(area1 > area0 + 2, `dorm1 grew ${area0.toFixed(1)} → ${area1.toFixed(1)}`);
  step('drag wall, rooms recomputed');
  await shot('05-wall');

  const wallJson = (id: string) => ed<string>(`JSON.stringify(e.model.walls.find(w => w.id === '${id}'))`);
  const east = await wallJson('w-east-2');
  await drag(page, await scr(14.02, 3.5, 0.6), await scr(13.4, 3.5, 0.6));
  assert.equal(await wallJson('w-east-2'), east, 'facade wall did not move');
  assert.match(await page.locator('#toast').textContent() ?? '', /fachada/, 'explains why');
  step('facade walls are locked');

  // Segment of the corridor wall under x=6.4, and its neighbours along the same line.
  const seg = await ed<{ id: string; west: string; east: string }>(`(() => {
    const on = x => e.model.walls.find(w => Math.abs(w.a[1] - 5.44) < 0.01 && Math.abs(w.b[1] - 5.44) < 0.01 && Math.min(w.a[0], w.b[0]) < x && Math.max(w.a[0], w.b[0]) > x);
    const s = on(6.4); return { id: s.id, west: on(Math.min(s.a[0], s.b[0]) - 0.05).id, east: on(Math.max(s.a[0], s.b[0]) + 0.05).id };
  })()`);
  const west = await wallJson(seg.west), eastSeg = await wallJson(seg.east);
  await drag(page, await scr(6.4, 5.44, 0.6), await scr(6.4, 5.14, 0.6));
  const moved = JSON.parse(await wallJson(seg.id));
  assert.ok(Math.abs(moved.a[1] - 5.14) < 0.03, `segment moved (${moved.a[1]})`);
  assert.equal(await wallJson(seg.west), west, 'neighbour segment west untouched');
  assert.equal(await wallJson(seg.east), eastSeg, 'neighbour segment east untouched');
  await page.waitForTimeout(300);
  assert.ok(!/no cabe/.test(await page.locator('#issues').textContent() ?? ''), 'doors still fit after wall drags');
  step('only the dragged segment moves');

  const nOpen = await ed<number>('e.model.openings.length');
  await page.click('[data-opening=window]');
  const wp = await scr(11.0, 5.44, 0.6);
  await page.mouse.move(wp[0], wp[1]);
  await page.mouse.click(wp[0], wp[1]);
  await page.waitForTimeout(300);
  assert.equal(await ed<number>('e.model.openings.length'), nOpen + 1, 'window placed');
  step('place window on wall');

  const nWalls = await ed<number>('e.model.walls.length');
  await page.click('[data-tool=wall]');
  await page.mouse.click(...(await scr(11.0, 1.44)));
  await page.mouse.move(...(await scr(11.0, 3.4)));
  await page.waitForTimeout(150);
  await shot('06-drawing');
  await page.mouse.click(...(await scr(11.0, 3.4)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  assert.equal(await ed<number>('e.model.walls.length'), nWalls + 2, 'wall drawn + facade wall split where it meets');
  assert.ok(await ed<boolean>(`e.model.walls.filter(w => w.id.startsWith('w-salon-balcony')).length === 2`), 'salon/balcony wall split at the junction');
  step('draw wall, existing wall split at junction');

  const labels = await page.locator('.room-label').count();
  const rooms = await ed<number>('e.model.rooms.length');
  assert.equal(labels, rooms, `no leaked labels (${labels} labels, ${rooms} rooms)`);
  step('labels not duplicated');

  // ── Templates fork on edit
  const designs0 = await ed<number>('e.store.data.designs.length');
  await page.selectOption('#doc', 'tpl:open-kitchen');
  await page.waitForTimeout(400);
  await page.click('#modes button[data-mode=furnish]');
  await drag(page, await scr(10.4, 8.75, 0.5), await scr(10.4, 9.3, 0.5));
  assert.match(await ed<string>('e.doc'), /^des:/, 'editing a template forks it');
  assert.equal(await ed<number>('e.store.data.designs.length'), designs0 + 1);
  step('template forks into a design');

  // ── Export → import round-trip
  const dl = page.waitForEvent('download');
  await page.click('#btn-export');
  const file = await (await dl).path();
  const json = JSON.parse(readFileSync(file!, 'utf8'));
  assert.equal(json.extends, 'open-kitchen');
  assert.ok(json.ops.length > 0);
  const sorted = 'JSON.stringify([...e.model.furniture].sort((a, b) => a.id.localeCompare(b.id)))';
  const modelBefore = await ed<string>(sorted);
  await page.setInputFiles('#file', file!);
  await page.waitForTimeout(500);
  assert.equal(await ed<string>(sorted), modelBefore, 'imported design equals exported one');
  step('export/import round-trip');

  // ── Persistence
  const doc = await ed<string>('e.doc');
  await page.reload();
  await page.waitForTimeout(1200);
  assert.equal(await ed<string>('e.doc'), doc, 'reopens last design');
  step('persists across reload');
  await page.click('[data-cam=iso]');
  await page.waitForTimeout(300);
  await shot('07-final');

  assert.deepEqual(errors, [], 'no JS errors');
  console.log('\nAll editor checks passed.');
} finally {
  await browser.close();
  await server.close();
}
