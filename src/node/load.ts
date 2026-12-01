import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import base from '../../model/base';
import { buildModel, diffModels, parentOf, type ReformRegistry } from '../core/reform';
import type { Reform } from '../core/types';

export const ROOT = join(import.meta.dirname, '../..');
export const REFORMS_DIR = join(ROOT, 'model/reforms');
export const OUT_DIR = join(ROOT, 'out');

export async function loadRegistry(): Promise<ReformRegistry> {
  const reg: ReformRegistry = {};
  for (const f of readdirSync(REFORMS_DIR)) {
    if (f.endsWith('.ts')) {
      const mod = await import(pathToFileURL(join(REFORMS_DIR, f)).href);
      reg[basename(f, '.ts')] = mod.default as Reform;
    } else if (f.endsWith('.json')) {
      // Designs exported from the web editor (Exportar) can be dropped here as-is.
      const r = JSON.parse(readFileSync(join(REFORMS_DIR, f), 'utf8'));
      if (r.kind !== 'base-fix') reg[basename(f, '.json')] = r as Reform;
    }
  }
  return reg;
}

/** Load a reform (or 'base') with its parent model and diff vs parent. */
export async function loadVariant(id = 'base') {
  const registry = await loadRegistry();
  const model = buildModel(base, registry, id);
  const parentId = id === 'base' ? undefined : parentOf(registry, id);
  const parent = parentId ? buildModel(base, registry, parentId) : undefined;
  const diff = parent ? diffModels(parent, model) : undefined;
  const diffVsBase = id === 'base' ? undefined : diffModels(base, model);
  return { id, registry, base, model, parentId, parent, diff, diffVsBase };
}

export function parseArgs(argv = process.argv.slice(2)) {
  const flags: Record<string, string | true> = {};
  const pos: string[] = [];
  for (const a of argv) {
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      flags[k] = v ?? true;
    } else pos.push(a);
  }
  return { flags, pos };
}
