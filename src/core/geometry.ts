import type { FlatModel, Opening, Vec2, Wall } from './types';
import type { ResolvedFurniture } from './catalog';

export const len = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const r2 = (v: number) => Math.round(v * 100) / 100;

export function polygonArea(p: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a / 2);
}

export function polygonCentroid(p: Vec2[]): Vec2 {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    const f = x1 * y2 - x2 * y1;
    a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  return [cx / (3 * a), cy / (3 * a)];
}

export function bbox(p: Vec2[]) {
  const xs = p.map(v => v[0]), ys = p.map(v => v[1]);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

export function pointInPolygon([x, y]: Vec2, p: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Rotate a local plan vector clockwise (plan view, y down) by deg. */
export function rotate([x, y]: Vec2, deg: number): Vec2 {
  const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
  return [x * c - y * s, x * s + y * c];
}

/** Oriented rectangle corners: center, half extents along local x/y, rotation. */
export function rectCorners(c: Vec2, w: number, d: number, deg: number): Vec2[] {
  return ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as Vec2[]).map(v => {
    const [rx, ry] = rotate(v, deg);
    return [c[0] + rx, c[1] + ry];
  });
}

export function furnitureFootprint(f: ResolvedFurniture, shrink = 0): Vec2[] {
  return rectCorners(f.pos, Math.max(0.01, f.size[0] - 2 * shrink), Math.max(0.01, f.size[1] - 2 * shrink), f.rot);
}

/** Unit direction and left normal (in plan coords) of a wall. */
export function wallFrame(w: Wall) {
  const L = len(w.a, w.b);
  const dir: Vec2 = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L];
  const normal: Vec2 = [-dir[1], dir[0]];
  return { L, dir, normal };
}

export const at = (w: Wall, t: number, n = 0): Vec2 => {
  const { dir, normal } = wallFrame(w);
  return [w.a[0] + dir[0] * t + normal[0] * n, w.a[1] + dir[1] * t + normal[1] * n];
};

/** Wall footprint rectangle (extended by half thickness at both ends so corners close). */
export function wallFootprint(w: Wall, from = -w.thickness / 2, to?: number): Vec2[] {
  const { L } = wallFrame(w);
  const end = to ?? L + w.thickness / 2;
  const h = w.thickness / 2;
  return [at(w, from, -h), at(w, end, -h), at(w, end, h), at(w, from, h)];
}

export function openingDefaults(o: Opening) {
  const isWindow = o.kind === 'window';
  return {
    sill: isWindow ? o.sill ?? 0.9 : 0,
    head: o.head ?? (isWindow ? 2.2 : 2.1),
    hinge: o.hinge ?? 'start',
  };
}

/** Which side of the wall (+1 = normal side, -1 = opposite) a room is on. */
export function roomSide(model: FlatModel, w: Wall, roomId?: string): 1 | -1 {
  const room = model.rooms.find(r => r.id === roomId);
  if (!room) return 1;
  const c = polygonCentroid(room.polygon);
  const { normal } = wallFrame(w);
  const mid: Vec2 = [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2];
  return (c[0] - mid[0]) * normal[0] + (c[1] - mid[1]) * normal[1] >= 0 ? 1 : -1;
}

/** Side of the wall a door swings to: explicit `swing`, else the side of its opensInto room. */
export function openingSide(model: FlatModel, w: Wall, o: Opening): 1 | -1 {
  return o.swing ?? roomSide(model, w, o.opensInto);
}

/** Solid intervals along a wall, i.e. the wall minus its openings. */
export function solidIntervals(w: Wall, openings: Opening[]): [number, number][] {
  const L = len(w.a, w.b);
  const cuts = openings
    .map(o => [o.offset - o.width / 2, o.offset + o.width / 2] as [number, number])
    .sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  let cur = -w.thickness / 2;
  for (const [s, e] of cuts) {
    if (s > cur) out.push([cur, s]);
    cur = Math.max(cur, e);
  }
  if (cur < L + w.thickness / 2) out.push([cur, L + w.thickness / 2]);
  return out;
}

// --- Separating axis test for convex polygons ---
function axes(p: Vec2[]): Vec2[] {
  return p.map((v, i) => {
    const n = p[(i + 1) % p.length];
    return [-(n[1] - v[1]), n[0] - v[0]] as Vec2;
  });
}
function project(p: Vec2[], ax: Vec2) {
  let min = Infinity, max = -Infinity;
  for (const v of p) {
    const d = v[0] * ax[0] + v[1] * ax[1];
    min = Math.min(min, d); max = Math.max(max, d);
  }
  return [min, max];
}
export function convexOverlap(p: Vec2[], q: Vec2[]): boolean {
  for (const ax of [...axes(p), ...axes(q)]) {
    const [a0, a1] = project(p, ax), [b0, b1] = project(q, ax);
    if (a1 <= b0 || b1 <= a0) return false;
  }
  return true;
}
