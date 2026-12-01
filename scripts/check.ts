// Usage: npm run check -- [reformId|base] [--json]
import { checkModel, formatReport } from '../src/core/check';
import { loadVariant, parseArgs } from '../src/node/load';

const { flags, pos } = parseArgs();
const v = await loadVariant(pos[0] ?? 'base');
const rep = checkModel(v.model, { base: v.base, diff: v.diffVsBase });
if (flags.json) console.log(JSON.stringify({ id: v.id, parent: v.parentId, diff: v.diff, ...rep }, null, 2));
else console.log(formatReport(rep, `${v.id} — ${v.model.name}${v.parentId ? ` (extends ${v.parentId})` : ''}`, v.diff));
process.exitCode = rep.issues.some(i => i.level === 'error') ? 1 : 0;
