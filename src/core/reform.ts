import { normalizeWalls } from './walls';
import { COLLECTION, type FlatModel, type Furniture, type Kind, type KindMap, type Op, type Opening, type Reform, type Room, type Vec2, type Wall } from './types';

// ---- Op builders (use these in reform files) ----

export const add = {
  wall: (item: Wall): Op => ({ op: 'add', kind: 'wall', item }),
  opening: (item: Opening): Op => ({ op: 'add', kind: 'opening', item }),
  room: (item: Room): Op => ({ op: 'add', kind: 'room', item }),
  furniture: (...items: Furniture[]): Op[] => items.map(item => ({ op: 'add', kind: 'furniture', item })),
};

export const remove = {
  wall: (...ids: string[]): Op[] => ids.map(id => ({ op: 'remove', kind: 'wall', id })),
  opening: (...ids: string[]): Op[] => ids.map(id => ({ op: 'remove', kind: 'opening', id })),
  room: (...ids: string[]): Op[] => ids.map(id => ({ op: 'remove', kind: 'room', id })),
  furniture: (...ids: string[]): Op[] => ids.map(id => ({ op: 'remove', kind: 'furniture', id })),
};

export const update = {
  wall: (id: string, patch: Partial<Wall>): Op => ({ op: 'update', kind: 'wall', id, patch }),
  opening: (id: string, patch: Partial<Opening>): Op => ({ op: 'update', kind: 'opening', id, patch }),
  room: (id: string, patch: Partial<Room>): Op => ({ op: 'update', kind: 'room', id, patch }),
  furniture: (id: string, patch: Partial<Furniture>): Op => ({ op: 'update', kind: 'furniture', id, patch }),
};

export const defineReform = (r: Reform) => r;

// ---- Applying ----

export type ReformRegistry = Record<string, Reform>;

/**
 * Apply ops to a copy of the model. Strict mode throws on unknown/duplicate ids (code reforms);
 * lenient mode skips them and lets `add` replace (editor designs, which may outlive changes to their parent).
 */
export function applyOps(model: FlatModel, ops: Op[], ctx: string, lenient = false): FlatModel {
  const m: FlatModel = structuredClone(model);
  for (const op of ops) {
    const list = m[COLLECTION[op.kind]] as { id: string }[];
    if (op.op === 'add') {
      const existing = list.findIndex(x => x.id === op.item.id);
      if (existing >= 0 && !lenient) throw new Error(`[${ctx}] add ${op.kind}: id '${op.item.id}' already exists`);
      if (existing >= 0) list[existing] = structuredClone(op.item);
      else list.push(structuredClone(op.item));
      continue;
    }
    const idx = list.findIndex(x => x.id === op.id);
    if (idx < 0 && lenient) continue;
    if (idx < 0) throw new Error(`[${ctx}] ${op.op} ${op.kind}: no ${op.kind} with id '${op.id}'. Existing: ${list.map(x => x.id).join(', ')}`);
    if (op.op === 'remove') {
      list.splice(idx, 1);
      // Removing a wall also removes its openings.
      if (op.kind === 'wall') m.openings = m.openings.filter(o => o.wall !== op.id);
    } else {
      list[idx] = { ...list[idx], ...structuredClone(op.patch) };
    }
  }
  return m;
}

/** Resolve the extends-chain of a reform and apply all ops on top of base. */
export function buildModel(base: FlatModel, registry: ReformRegistry, reformId?: string, lenient = false): FlatModel {
  if (!reformId || reformId === 'base') return normalizeWalls(base);
  const chain: string[] = [];
  for (let id: string | undefined = reformId; id; id = registry[id]?.extends) {
    if (!registry[id]) throw new Error(`Unknown reform '${id}'. Available: ${Object.keys(registry).join(', ')}`);
    if (chain.includes(id)) throw new Error(`Cyclic extends: ${[...chain, id].join(' → ')}`);
    chain.unshift(id);
  }
  let m = normalizeWalls(base);
  for (const id of chain) {
    // Walls are re-split/merged after each step so ids stay predictable for the next reform in the chain.
    m = normalizeWalls(applyOps(m, registry[id].ops.flat(), id, lenient));
    m.name = registry[id].title;
  }
  return m;
}

export function parentOf(registry: ReformRegistry, reformId: string): string {
  return registry[reformId]?.extends ?? 'base';
}

// ---- Diff ----

export interface KindDiff { added: string[]; removed: string[]; changed: string[] }
export type ModelDiff = Record<Kind, KindDiff>;

export function diffModels(before: FlatModel, after: FlatModel): ModelDiff {
  const d = {} as ModelDiff;
  for (const kind of Object.keys(COLLECTION) as Kind[]) {
    const b = new Map((before[COLLECTION[kind]] as KindMap[Kind][]).map(x => [x.id, JSON.stringify(x)]));
    const a = new Map((after[COLLECTION[kind]] as KindMap[Kind][]).map(x => [x.id, JSON.stringify(x)]));
    d[kind] = {
      added: [...a.keys()].filter(k => !b.has(k)),
      removed: [...b.keys()].filter(k => !a.has(k)),
      changed: [...a.keys()].filter(k => b.has(k) && b.get(k) !== a.get(k)),
    };
  }
  d.wall = diffWalls(before.walls, after.walls);
  return d;
}

// Walls are compared by geometry, not id: splitting or merging a wall without moving it is not a change.
const LINE_TOL = 0.01;
function onLine(p: Wall, q: Vec2) {
  const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], L = Math.hypot(dx, dy);
  const t = ((q[0] - p.a[0]) * dx + (q[1] - p.a[1]) * dy) / L;
  const dist = Math.abs((q[0] - p.a[0]) * dy - (q[1] - p.a[1]) * dx) / L;
  return { t, ok: dist < LINE_TOL, L };
}
/** Fraction of `w` covered by collinear walls with the same thickness from `others`. */
function covered(w: Wall, others: Wall[]) {
  const spans: [number, number][] = [];
  for (const o of others) {
    if (Math.abs(o.thickness - w.thickness) > 1e-6 || o.height !== w.height) continue;
    const pa = onLine(w, o.a), pb = onLine(w, o.b);
    if (!pa.ok || !pb.ok) continue;
    spans.push([Math.max(0, Math.min(pa.t, pb.t)), Math.min(pa.L, Math.max(pa.t, pb.t))]);
  }
  spans.sort((x, y) => x[0] - y[0]);
  let cov = 0, cur = 0;
  for (const [s, e] of spans) { if (e > cur) { cov += e - Math.max(s, cur); cur = e; } }
  const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  return L ? cov / L : 1;
}
function diffWalls(before: Wall[], after: Wall[]): KindDiff {
  const bIds = new Map(before.map(w => [w.id, w]));
  const aIds = new Set(after.map(w => w.id));
  const added: string[] = [], changed: string[] = [], removed: string[] = [];
  for (const w of after) {
    const same = covered(w, before) > 0.99;
    const old = bIds.get(w.id);
    if (!old) { if (!same) added.push(w.id); continue; }
    if (!same || covered(old, after) < 0.99 || (old.structural ?? 'unknown') !== (w.structural ?? 'unknown')) changed.push(w.id);
  }
  for (const w of before) if (!aIds.has(w.id) && covered(w, after) < 0.99) removed.push(w.id);
  return { added, removed, changed };
}

/**
 * Ops that turn `before` into `after`. Changed items become remove + add (full replacement),
 * which survives JSON round-trips (no undefined-valued patches).
 */
export function diffToOps(before: FlatModel, after: FlatModel): Op[] {
  const ops: Op[] = [];
  for (const kind of Object.keys(COLLECTION) as Kind[]) {
    const b = new Map((before[COLLECTION[kind]] as KindMap[Kind][]).map(x => [x.id, x]));
    const a = new Map((after[COLLECTION[kind]] as KindMap[Kind][]).map(x => [x.id, x]));
    for (const [id, item] of a) {
      const old = b.get(id);
      if (old && JSON.stringify(old) === JSON.stringify(item)) continue;
      if (old) ops.push({ op: 'remove', kind, id });
      ops.push({ op: 'add', kind, item: JSON.parse(JSON.stringify(item)) });
    }
    for (const id of b.keys()) if (!a.has(id)) ops.push({ op: 'remove', kind, id });
  }
  return ops;
}
