import { len, pointInPolygon, polygonArea, polygonCentroid } from './geometry';
import type { FlatModel, Room, Vec2 } from './types';

// Detect rooms as the enclosed faces of the wall graph (centerlines), then inset by half wall thickness.
// Existing rooms keep their id/name/type when their centroid falls inside a detected face.

const SNAP = 0.1; // endpoint-to-wall snapping (traced walls don't meet exactly)
const MERGE = 0.02; // vertex merge tolerance
const MIN_AREA = 0.5; // m², ignore slivers
/** Walls lower than this don't split rooms (bar counters, half walls). */
const MIN_DIVIDER_HEIGHT = 1.5;

const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const cross = (a: Vec2, b: Vec2) => a[0] * b[1] - a[1] * b[0];
const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];

function projectOnSegment(p: Vec2, a: Vec2, b: Vec2) {
  const ab = sub(b, a), L2 = dot(ab, ab);
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2));
  const q: Vec2 = [a[0] + ab[0] * t, a[1] + ab[1] * t];
  return { q, t, d: len(p, q) };
}

function segIntersection(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = sub(b, a), s = sub(d, c), den = cross(r, s);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(c, a), s) / den, u = cross(sub(c, a), r) / den;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return [a[0] + r[0] * t, a[1] + r[1] * t];
}

interface Face { poly: Vec2[]; thick: number[]; area: number }

export function wallFaces(model: FlatModel): Face[] {
  const segs = model.walls
    .filter(w => (w.height ?? model.ceilingHeight) >= MIN_DIVIDER_HEIGHT)
    .map(w => ({ a: [...w.a] as Vec2, b: [...w.b] as Vec2, t: w.thickness }));

  // 1. Snap dangling endpoints onto nearby walls.
  for (const s of segs) for (const end of ['a', 'b'] as const) {
    let best: { q: Vec2; d: number } | undefined;
    for (const o of segs) {
      if (o === s) continue;
      const pr = projectOnSegment(s[end], o.a, o.b);
      if (!best || pr.d < best.d) best = pr;
    }
    // Already touching a wall → leave it; otherwise snap to the nearest wall within range.
    if (best && best.d >= MERGE && best.d < SNAP) s[end] = best.q;
  }

  // 2. Vertices (merged) and split points per segment.
  const verts: Vec2[] = [];
  const vid = (p: Vec2) => {
    const i = verts.findIndex(v => len(v, p) < MERGE);
    if (i >= 0) return i;
    verts.push(p);
    return verts.length - 1;
  };
  const edges = new Map<string, { u: number; v: number; t: number }>();
  for (const s of segs) {
    const pts: { t: number; p: Vec2 }[] = [{ t: 0, p: s.a }, { t: 1, p: s.b }];
    for (const o of segs) {
      if (o === s) continue;
      for (const p of [o.a, o.b]) {
        const pr = projectOnSegment(p, s.a, s.b);
        if (pr.d < MERGE) pts.push({ t: pr.t, p: pr.q });
      }
      const x = segIntersection(s.a, s.b, o.a, o.b);
      if (x) pts.push({ t: projectOnSegment(x, s.a, s.b).t, p: x });
    }
    pts.sort((p, q) => p.t - q.t);
    for (let i = 1; i < pts.length; i++) {
      const u = vid(pts[i - 1].p), v = vid(pts[i].p);
      if (u === v) continue;
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      const e = edges.get(key);
      edges.set(key, { u: Math.min(u, v), v: Math.max(u, v), t: Math.max(e?.t ?? 0, s.t) });
    }
  }

  // 3. Prune dangling edges (degree-1 vertices) repeatedly.
  let changed = true;
  while (changed) {
    changed = false;
    const deg = new Map<number, number>();
    for (const e of edges.values()) { deg.set(e.u, (deg.get(e.u) ?? 0) + 1); deg.set(e.v, (deg.get(e.v) ?? 0) + 1); }
    for (const [k, e] of edges) if ((deg.get(e.u) ?? 0) < 2 || (deg.get(e.v) ?? 0) < 2) { edges.delete(k); changed = true; }
  }

  // 4. Faces via half-edge traversal.
  const adj = new Map<number, { to: number; ang: number; t: number }[]>();
  for (const e of edges.values()) for (const [a, b] of [[e.u, e.v], [e.v, e.u]]) {
    const d = sub(verts[b], verts[a]);
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a)!.push({ to: b, ang: Math.atan2(d[1], d[0]), t: e.t });
  }
  for (const l of adj.values()) l.sort((p, q) => p.ang - q.ang);
  const used = new Set<string>();
  const faces: Face[] = [];
  for (const [start, outs] of adj) for (const first of outs) {
    if (used.has(`${start}>${first.to}`)) continue;
    const ids: number[] = [], thick: number[] = [];
    let u = start, h = first;
    for (let guard = 0; guard < 10000 && !used.has(`${u}>${h.to}`); guard++) {
      used.add(`${u}>${h.to}`);
      ids.push(u); thick.push(h.t);
      const v = h.to, l = adj.get(v)!;
      // Next edge: the one just before the reverse edge in angular order.
      const back = l.findIndex(x => x.to === u);
      const nxt = l[(back - 1 + l.length) % l.length];
      u = v; h = nxt;
    }
    // Remove spikes (a→b→a) left by bridge edges.
    let poly = ids.map(i => verts[i]), th = thick;
    for (let k = 0; k < poly.length && poly.length > 2; ) {
      const n = poly.length, prev = poly[(k - 1 + n) % n], next = poly[(k + 1) % n];
      if (len(prev, next) < 1e-9) {
        const drop = [k, (k + 1) % n].sort((p, q) => q - p);
        for (const d of drop) { poly = poly.filter((_, j) => j !== d); th = th.filter((_, j) => j !== d); }
        k = 0;
      } else k++;
    }
    if (poly.length < 3) continue;
    let a = 0;
    for (let i = 0; i < poly.length; i++) a += cross(poly[i], poly[(i + 1) % poly.length]);
    faces.push({ poly, thick: th, area: a / 2 });
  }
  // Interior faces share one orientation; outer boundaries have the other one.
  return faces.filter(f => f.area > MIN_AREA);
}

/** Offset each edge inward by half its wall thickness. Polygon must have positive signed area. */
function inset(poly: Vec2[], thick: number[]): Vec2[] {
  const n = poly.length;
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % n], L = len(p, q);
    const d: Vec2 = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
    const nIn: Vec2 = [-d[1], d[0]];
    const o = thick[i] / 2;
    return { p: [p[0] + nIn[0] * o, p[1] + nIn[1] * o] as Vec2, d, nIn, o };
  });
  return poly.map((p, i) => {
    const l1 = lines[(i - 1 + n) % n], l2 = lines[i];
    const den = cross(l1.d, l2.d);
    if (Math.abs(den) < 1e-6) return [p[0] + l2.nIn[0] * l2.o, p[1] + l2.nIn[1] * l2.o] as Vec2;
    const t = cross(sub(l2.p, l1.p), l2.d) / den;
    return [l1.p[0] + l1.d[0] * t, l1.p[1] + l1.d[1] * t] as Vec2;
  });
}

const round = (p: Vec2): Vec2 => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000];

export function detectRooms(model: FlatModel, previous: Room[] = model.rooms): Room[] {
  const faces = wallFaces(model);
  const out: Room[] = [];
  const taken = new Set<string>();
  // Largest faces pick first so a merged space inherits the biggest old room's name.
  const sorted = faces.map(f => ({ ...f, inner: inset(f.poly, f.thick).map(round) }))
    .filter(f => polygonArea(f.inner) > MIN_AREA)
    .sort((p, q) => q.area - p.area);
  let n = 1;
  for (const f of sorted) {
    const candidates = previous
      .filter(r => !taken.has(r.id) && pointInPolygon(polygonCentroid(r.polygon), f.poly))
      .sort((p, q) => polygonArea(q.polygon) - polygonArea(p.polygon));
    const prev = candidates[0];
    if (prev) {
      taken.add(prev.id);
      out.push({ ...prev, polygon: f.inner });
    } else {
      let id: string;
      do id = `room-${n++}`; while (previous.some(r => r.id === id) || out.some(r => r.id === id));
      out.push({ id, name: 'Habitación nueva', type: 'other', polygon: f.inner });
    }
  }
  return out;
}
