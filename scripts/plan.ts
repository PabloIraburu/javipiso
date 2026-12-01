// Usage: npm run plan -- [reformId|base] [--vs=base] [--no-labels]
// Writes out/<id>/plan.svg + plan.png (2D plan with 1m grid, diff highlighted vs parent or --vs).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildModel, diffModels } from '../src/core/reform';
import { renderPlanSvg } from '../src/core/svg';
import { loadVariant, OUT_DIR, parseArgs } from '../src/node/load';

const { flags, pos } = parseArgs();
const v = await loadVariant(pos[0] ?? 'base');
let { parent, diff } = v;
if (typeof flags.vs === 'string') {
  parent = buildModel(v.base, v.registry, flags.vs);
  diff = diffModels(parent, v.model);
}
const svg = renderPlanSvg(v.model, { title: `${v.id} — ${v.model.name}`, parent, diff, furnitureLabels: !flags['no-labels'] });
const dir = join(OUT_DIR, v.id);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'plan.svg'), svg);
await sharp(Buffer.from(svg)).resize({ width: 1800 }).png().toFile(join(dir, 'plan.png'));
console.log(`wrote ${join(dir, 'plan.png')}`);
