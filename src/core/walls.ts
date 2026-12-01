// Wall graph normalization: every wall is split where another wall touches or crosses it,
// short dangling overhangs are trimmed and collinear pieces with nothing between them are merged.
// Idempotent. Applied to base, after every reform and after every editor change.
import { at, len, wallFrame } from './geometry';
import type { FlatModel, Opening, Vec2, Wall } from './types';

const SNAP = 0.07; // traced endpoints this close to a wall get attached to it
const EPS = 0.005;
const MIN_STUB = 0.15; // dangling pieces shorter than this are trimmed

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
const r3 = (p: Vec2): Vec2 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

function proj(w: Wall, p: Vec2) {
  const { L, dir } = wallFrame(w);
  const t = dot(sub(p, w.a), dir);
  const tc = Math.max(0, Math.min(L, t));
  return { t, tc, L, q: at(w, tc), d: len(p, at(w, tc)) };
}

function crossing(a: Wall, b: Wall): Vec2 | null {
  const r = sub(a.b, a.a), s = sub(b.b, b.a), den = cross(r, s);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(b.a, a.a), s) / den, u = cross(sub(b.a, a.a), r) / den;
  const La = len(a.a, a.b), Lb = len(b.a, b.b);
  if (t * La <= EPS || t * La >= La - EPS || u * Lb <= EPS || u * Lb >= Lb - EPS) return null;
  return [a.a[0] + r[0] * t, a.a[1] + r[1] * t];
}

const touchesSomething = (m: FlatModel, w: Wall, p: Vec2) =>
  m.walls.some(o => o.id !== w.id && proj(o, p).d < EPS * 2);

function uniqueId(m: FlatModel, base: string, n = 2) {
  while (m.walls.some(w => w.id === `${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** Attach endpoints that stop just short of / just past another wall onto it. */
function snapEndpoints(m: FlatModel) {
  for (const w of m.walls) for (const end of ['a', 'b'] as const) {
    if (touchesSomething(m, w, w[end])) continue;
    let best: { q: Vec2; d: number } | undefined;
    for (const o of m.walls) {
      if (o.id === w.id) continue;
      for (const e of [o.a, o.b]) { const d = len(e, w[end]); if (d < SNAP && (!best || d < best.d)) best = { q: e, d }; }
    }
    if (!best) for (const o of m.walls) {
      if (o.id === w.id) continue;
      const pr = proj(o, w[end]);
      if (pr.d < SNAP && (!best || pr.d < best.d)) best = { q: pr.q, d: pr.d };
    }
    if (best) w[end] = r3(best.q);
  }
}

function splitAll(m: FlatModel) {
  const out: Wall[] = [];
  const moved = new Map<string, { wall: string; offset: number }>();
  for (const w of m.walls) {
    const L = len(w.a, w.b);
    const ts: number[] = [];
    for (const o of m.walls) {
      if (o.id === w.id) continue;
      for (const e of [o.a, o.b]) {
        const pr = proj(w, e);
        if (pr.d < EPS * 2 && pr.t > MIN_STUB / 3 && pr.t < L - MIN_STUB / 3) ts.push(pr.t);
      }
      const x = crossing(w, o);
      if (x) ts.push(proj(w, x).t);
    }
    const cuts = [...new Set(ts.sort((p, q) => p - q).map(t => Math.round(t * 1000) / 1000))]
      .filter((t, i, arr) => i === 0 || t - arr[i - 1] > 0.01);
    if (!cuts.length) { out.push(w); continue; }
    const bounds = [0, ...cuts, L];
    const pieces: Wall[] = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const id = i === 0 ? w.id : uniqueId({ ...m, walls: [...m.walls, ...out, ...pieces] }, w.id);
      pieces.push({ ...w, id, a: r3(at(w, bounds[i])), b: r3(at(w, bounds[i + 1])) });
    }
    for (const o of m.openings.filter(o => o.wall === w.id)) {
      const k = Math.max(0, bounds.findIndex((b, i) => i < bounds.length - 1 && o.offset >= b && o.offset < bounds[i + 1]));
      // If a new junction lands inside the opening, slide it fully onto its piece when it fits.
      const pl = bounds[k + 1] - bounds[k];
      let off = o.offset - bounds[k];
      if (pl >= o.width) off = Math.max(o.width / 2, Math.min(pl - o.width / 2, off));
      moved.set(o.id, { wall: pieces[k].id, offset: Math.round(off * 1000) / 1000 });
    }
    out.push(...pieces);
  }
  m.walls = out;
  m.openings = m.openings.map(o => (moved.has(o.id) ? { ...o, ...moved.get(o.id)! } : o));
}

function trimStubs(m: FlatModel) {
  let changed = true;
  while (changed) {
    changed = false;
    for (const w of m.walls) {
      if (len(w.a, w.b) >= MIN_STUB) continue;
      const freeA = !touchesSomething(m, w, w.a), freeB = !touchesSomething(m, w, w.b);
      if (freeA || freeB) {
        m.walls = m.walls.filter(x => x !== w);
        m.openings = m.openings.filter(o => o.wall !== w.id);
        changed = true;
        break;
      }
    }
  }
}

const sameKind = (a: Wall, b: Wall) =>
  a.thickness === b.thickness && a.height === b.height && (a.structural ?? 'unknown') === (b.structural ?? 'unknown') && !!a.exterior === !!b.exterior;

/** Merge two collinear walls meeting at a point no other wall touches (e.g. after deleting the wall that split them). */
function mergeCollinear(m: FlatModel) {
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (const a of m.walls) for (const b of m.walls) {
      if (a === b || !sameKind(a, b)) continue;
      if (Math.abs(cross(wallFrame(a).dir, wallFrame(b).dir)) > 1e-3) continue;
      for (const ea of ['a', 'b'] as const) for (const eb of ['a', 'b'] as const) {
        const p = a[ea];
        if (len(p, b[eb]) > EPS) continue;
        if (m.walls.some(o => o !== a && o !== b && proj(o, p).d < EPS * 2)) continue;
        const farA = ea === 'a' ? a.b : a.a, farB = eb === 'a' ? b.b : b.a;
        if (dot(sub(farA, p), sub(farB, p)) >= 0) continue; // overlapping, not a continuation
        const merged: Wall = { ...a, a: ea === 'a' ? farB : a.a, b: ea === 'b' ? farB : a.b };
        const reproject = (o: Opening, from: Wall): Opening => ({ ...o, wall: a.id, offset: Math.round(proj(merged, at(from, o.offset)).t * 1000) / 1000 });
        m.openings = m.openings.map(o => (o.wall === a.id ? reproject(o, a) : o.wall === b.id ? reproject(o, b) : o));
        m.walls = m.walls.filter(x => x !== b).map(x => (x === a ? merged : x));
        changed = true;
        break outer;
      }
    }
  }
}

/** Slide openings that overhang their wall back onto it (when the wall is long enough). */
function fitOpenings(m: FlatModel) {
  const walls = new Map(m.walls.map(w => [w.id, w]));
  m.openings = m.openings.map(o => {
    const w = walls.get(o.wall);
    if (!w) return o;
    const L = len(w.a, w.b);
    if (L < o.width) return o;
    const off = Math.round(Math.max(o.width / 2, Math.min(L - o.width / 2, o.offset)) * 1000) / 1000;
    return off === o.offset ? o : { ...o, offset: off };
  });
}

export function normalizeWalls(model: FlatModel): FlatModel {
  const m: FlatModel = structuredClone(model);
  snapEndpoints(m);
  splitAll(m);
  trimStubs(m);
  mergeCollinear(m);
  fitOpenings(m);
  return m;
}
