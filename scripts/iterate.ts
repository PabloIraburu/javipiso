// Usage: npm run iterate -- <reformId|base> [--no-3d] [--rooms] [--views=...]
// One-shot agent loop: typecheck → check → 2D plan → 3D renders. Stops at the first hard failure.
import { spawnSync } from 'node:child_process';
import { parseArgs, ROOT } from '../src/node/load';

const { flags, pos } = parseArgs();
const id = pos[0] ?? 'base';
const run = (label: string, cmd: string, args: string[]) => {
  console.log(`\n── ${label} ──`);
  return spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' }).status ?? 1;
};

if (run('typecheck', 'npx', ['tsc', '--noEmit']) !== 0) process.exit(1);
const checkStatus = run('check', 'npx', ['tsx', 'scripts/check.ts', id]);
if (run('plan', 'npx', ['tsx', 'scripts/plan.ts', id]) !== 0) process.exit(1);
if (!flags['no-3d']) {
  const extra = [flags.rooms && '--rooms', typeof flags.views === 'string' && `--views=${flags.views}`].filter(Boolean) as string[];
  if (run('render', 'npx', ['tsx', 'scripts/render.ts', id, ...extra]) !== 0) process.exit(1);
}
console.log(`\nOutputs in out/${id}/ — read plan.png first, then 3d-*.png.`);
process.exit(checkStatus);
