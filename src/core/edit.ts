// Pure editing operations used by the web editor (and usable by agents/tests).
import { at, len, wallFrame } from './geometry';
import type { FlatModel, Opening, Vec2, Wall } from './types';

const JOINT = 0.07; // endpoints closer than this are considered connected (traced data is ~5cm off)

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
export const round = (v: number, step = 0.005) => Number((Math.round(v / step) * step).toFixed(4));
const roundP = (p: Vec2): Vec2 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

export function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 7)}`;
}

export function projectOnWall(w: Wall, p: Vec2) {
  const { L, dir, normal } = wallFrame(w);
  const rel = sub(p, w.a);
  const t = dot(rel, dir);
  const tc = Math.max(0, Math.min(L, t));
  const q = at(w, tc);
  return { t, tc, L, q, dist: len(p, q), side: (dot(rel, normal) >= 0 ? 1 : -1) as 1 | -1 };
}

export function nearestWall(model: FlatModel, p: Vec2, maxDist = Infinity, exclude?: string) {
  let best: { wall: Wall } & ReturnType<typeof projectOnWall> | undefined;
  for (const w of model.walls) {
    if (w.id === exclude) continue;
    const pr = projectOnWall(w, p);
    if (pr.dist <= maxDist && (!best || pr.dist < best.dist)) best = { wall: w, ...pr };
  }
  return best;
}

function lineIntersect(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(q, p), e) / den;
  return [p[0] + d[0] * t, p[1] + d[1] * t];
}
const dirOf = (w: Wall): Vec2 => wallFrame(w).dir;
const parallel = (a: Wall, b: Wall) => Math.abs(cross(dirOf(a), dirOf(b))) < 0.2;

/** Walls (other than `id`) with an endpoint touching wall `id` (on its body or at its ends). */
function attachedTo(model: FlatModel, w: Wall) {
  const out: { wall: Wall; end: 'a' | 'b' }[] = [];
  for (const o of model.walls) {
    if (o.id === w.id) continue;
    for (const end of ['a', 'b'] as const) {
      const pr = projectOnWall(w, o[end]);
      if (pr.dist < JOINT && pr.t > -JOINT && pr.t < pr.L + JOINT) out.push({ wall: o, end });
    }
  }
  return out;
}

/** Keep openings at the same absolute position after their walls moved. */
function reproject(before: FlatModel, after: FlatModel, wallIds: Set<string>): FlatModel {
  const oldWalls = new Map(before.walls.map(w => [w.id, w]));
  const newWalls = new Map(after.walls.map(w => [w.id, w]));
  after.openings = after.openings.map(o => {
    if (!wallIds.has(o.wall)) return o;
    const ow = oldWalls.get(o.wall)!, nw = newWalls.get(o.wall)!;
    return { ...o, offset: clampOffset(nw, o, projectOnWall(nw, at(ow, o.offset)).t) };
  });
  return after;
}

export function clampOffset(w: Wall, o: Pick<Opening, 'width'>, t: number) {
  const L = len(w.a, w.b);
  return round(Math.max(o.width / 2, Math.min(L - o.width / 2, t)), 0.01);
}

/** Drag a whole wall by `delta` (its perpendicular component). Connected walls stretch to stay attached. */
export function translateWall(model: FlatModel, id: string, delta: Vec2): FlatModel {
  const m: FlatModel = structuredClone(model);
  const w = m.walls.find(x => x.id === id)!;
  const orig = model.walls.find(x => x.id === id)!;
  const { dir, normal } = wallFrame(orig);
  const k = dot(delta, normal);
  const shift: Vec2 = [normal[0] * k, normal[1] * k];
  const newP = add(orig.a, shift);
  const touched = new Set([id]);

  // Own endpoints slide along the wall they're attached to (if not parallel).
  for (const end of ['a', 'b'] as const) {
    const host = model.walls.find(o => o.id !== id && !parallel(o, orig) && projectOnWall(o, orig[end]).dist < JOINT);
    const x = host ? lineIntersect(newP, dir, host.a, dirOf(host)) : null;
    w[end] = roundP(x ?? add(orig[end], shift));
  }
  // Walls attached to this one follow.
  for (const { wall, end } of attachedTo(model, orig)) {
    const o = m.walls.find(x => x.id === wall.id)!;
    const other = end === 'a' ? wall.b : wall.a;
    const x = parallel(wall, orig) ? null : lineIntersect(other, dirOf(wall), newP, dir);
    o[end] = roundP(x ?? add(wall[end], shift));
    touched.add(o.id);
  }
  return reproject(model, m, touched);
}

/** Move one endpoint (and every endpoint joined to it). */
export function moveEndpoint(model: FlatModel, id: string, end: 'a' | 'b', p: Vec2): FlatModel {
  const m: FlatModel = structuredClone(model);
  const orig = model.walls.find(x => x.id === id)!;
  const old = orig[end];
  const touched = new Set<string>();
  for (const w of m.walls) for (const e of ['a', 'b'] as const) {
    if (len(w[e], old) < JOINT) { w[e] = roundP(p); touched.add(w.id); }
  }
  return reproject(model, m, touched);
}

/** Change wall length by moving its `b` end along its direction. */
export function setWallLength(model: FlatModel, id: string, L: number): FlatModel {
  const w = model.walls.find(x => x.id === id)!;
  const { dir } = wallFrame(w);
  return moveEndpoint(model, id, 'b', [w.a[0] + dir[0] * L, w.a[1] + dir[1] * L]);
}

export interface Snap { p: Vec2; kind: 'endpoint' | 'wall' | 'grid' | 'angle' }

/**
 * Snap a cursor point for wall drawing: wall endpoints, then onto walls, then angle lock (from `from`), then grid.
 */
export function snapPoint(model: FlatModel, p: Vec2, opts: { from?: Vec2; grid?: number; radius?: number; free?: boolean } = {}): Snap {
  const r = opts.radius ?? 0.18, grid = opts.grid ?? 0.05;
  let best: Snap | undefined, bd = r;
  for (const w of model.walls) for (const e of [w.a, w.b]) {
    const d = len(e, p);
    if (d < bd) { bd = d; best = { p: [...e] as Vec2, kind: 'endpoint' }; }
  }
  if (best) return best;
  let q: Vec2 = [round(p[0], grid), round(p[1], grid)];
  let kind: Snap['kind'] = 'grid';
  if (opts.from && !opts.free) {
    // Lock to 45° steps from the start point.
    const d = sub(p, opts.from), L = Math.hypot(d[0], d[1]);
    const ang = Math.round(Math.atan2(d[1], d[0]) / (Math.PI / 4)) * (Math.PI / 4);
    const Ls = round(L, grid);
    q = [opts.from[0] + Math.cos(ang) * Ls, opts.from[1] + Math.sin(ang) * Ls];
    kind = 'angle';
  }
  const nw = nearestWall(model, q, r * 0.6);
  if (nw && nw.t > 0 && nw.t < nw.L) return { p: roundP(nw.q), kind: 'wall' };
  return { p: roundP(q), kind };
}
