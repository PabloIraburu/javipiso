import type { ReformRegistry } from '../core/reform';
import type { Reform } from '../core/types';

// Auto-discovers model/reforms/*.ts and *.json (designs exported from the editor) at build time.
const modules = import.meta.glob<{ default: Reform & { kind?: string } }>('../../model/reforms/*.{ts,json}', { eager: true });

export const registry: ReformRegistry = Object.fromEntries(
  Object.entries(modules)
    .filter(([, m]) => m.default.kind !== 'base-fix')
    .map(([p, m]) => [p.split('/').pop()!.replace(/\.(ts|json)$/, ''), m.default]),
);
