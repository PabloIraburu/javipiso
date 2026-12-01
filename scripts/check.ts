// Usage: npm run check -- [reformId|base] [--json] [--walls]
import { checkModel, formatReport } from '../src/core/check';
import { loadVariant, parseArgs } from '../src/node/load';

const { flags, pos } = parseArgs();
const v = await loadVariant(pos[0] ?? 'base');
const rep = checkModel(v.model, { base: v.base, diff: v.diffVsBase });
if (flags.json) console.log(JSON.stringify({ id: v.id, parent: v.parentId, diff: v.diff, ...rep }, null, 2));
else console.log(formatReport(rep, `${v.id} — ${v.model.name}${v.parentId ? ` (extends ${v.parentId})` : ''}`, v.diff));
if (flags.walls && !flags.json) {
  console.log('\n## Walls (id: a → b, thickness, flags) and their openings');
  for (const w of v.model.walls) {
    const ops = v.model.openings.filter(o => o.wall === w.id).map(o => `${o.id}@${o.offset}`).join(' ');
    console.log(`${w.id.padEnd(22)} [${w.a}] → [${w.b}]  t=${w.thickness}${w.exterior ? ' EXT' : ''}${w.structural && w.structural !== 'no' ? ` ${w.structural}` : ''}${ops ? `  {${ops}}` : ''}`);
  }
}
process.exitCode = rep.issues.some(i => i.level === 'error') ? 1 : 0;
