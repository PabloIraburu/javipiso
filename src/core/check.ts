import { CATALOG, resolveFurniture, type ResolvedFurniture } from './catalog';
import {
  at, bbox, convexOverlap, furnitureFootprint, len, openingDefaults, pointInPolygon, polygonArea, r2, rectCorners, openingSide, rotate,
  wallFootprint,
} from './geometry';
import type { ModelDiff } from './reform';
import type { FlatModel, Opening, Vec2, Wall } from './types';

export interface Issue { level: 'error' | 'warn' | 'info'; msg: string }

export interface CheckReport {
  rooms: { id: string; name: string; area: number; bbox: string; furniture: string[] }[];
  totalArea: number;
  issues: Issue[];
}

const TOL = 0.02; // furniture touching walls is fine

/** Rectangle in front of / swept by a door, on the given side. */
function doorZone(w: Wall, o: Opening, side: 1 | -1, depth: number): Vec2[] {
  const s = o.offset - o.width / 2, e = o.offset + o.width / 2, h = w.thickness / 2;
  return [at(w, s, side * h), at(w, e, side * h), at(w, e, side * (h + depth)), at(w, s, side * (h + depth))];
}

export function checkModel(model: FlatModel, opts: { base?: FlatModel; diff?: ModelDiff } = {}): CheckReport {
  const issues: Issue[] = [];
  const walls = new Map(model.walls.map(w => [w.id, w]));
  const furn = model.furniture.map(resolveFurniture);

  // ---- ids / references ----
  const seen = new Set<string>();
  for (const x of [...model.walls, ...model.openings, ...model.rooms, ...model.furniture]) {
    if (seen.has(x.id)) issues.push({ level: 'error', msg: `duplicate id '${x.id}'` });
    seen.add(x.id);
  }

  // ---- openings ----
  for (const o of model.openings) {
    const w = walls.get(o.wall);
    if (!w) { issues.push({ level: 'error', msg: `opening ${o.id}: wall '${o.wall}' not found` }); continue; }
    const L = len(w.a, w.b);
    if (o.offset - o.width / 2 < -0.01 || o.offset + o.width / 2 > L + 0.01)
      issues.push({ level: 'error', msg: `opening ${o.id} [${r2(o.offset - o.width / 2)}..${r2(o.offset + o.width / 2)}] exceeds wall ${w.id} length ${r2(L)}` });
    if ((o.kind === 'door' || o.kind === 'doubleDoor') && !o.opensInto && !o.swing)
      issues.push({ level: 'warn', msg: `door ${o.id} has no opensInto room` });
    if (o.opensInto && !model.rooms.some(r => r.id === o.opensInto))
      issues.push({ level: 'error', msg: `opening ${o.id}: opensInto room '${o.opensInto}' not found` });
  }
  const byWall = new Map<string, Opening[]>();
  for (const o of model.openings) byWall.set(o.wall, [...(byWall.get(o.wall) ?? []), o]);
  for (const [wid, os] of byWall) {
    const s = [...os].sort((a, b) => a.offset - b.offset);
    for (let i = 1; i < s.length; i++)
      if (s[i - 1].offset + s[i - 1].width / 2 > s[i].offset - s[i].width / 2 + 0.01)
        issues.push({ level: 'error', msg: `openings ${s[i - 1].id} and ${s[i].id} overlap on wall ${wid}` });
  }

  // ---- structural changes vs base ----
  if (opts.base && opts.diff) {
    const baseWalls = new Map(opts.base.walls.map(w => [w.id, w]));
    for (const id of [...opts.diff.wall.removed, ...opts.diff.wall.changed]) {
      const w = baseWalls.get(id)!;
      const verb = opts.diff.wall.removed.includes(id) ? 'removes' : 'modifies';
      if (w.exterior) issues.push({ level: 'error', msg: `reform ${verb} EXTERIOR wall ${id} (facade) — not allowed without permits` });
      else if (w.structural === 'yes' || w.structural === 'likely')
        issues.push({ level: 'warn', msg: `reform ${verb} wall ${id} marked structural='${w.structural}' — needs engineer check` });
      else if (w.structural === 'unknown') issues.push({ level: 'info', msg: `reform ${verb} wall ${id} (structural unknown)` });
    }
  }

  // ---- furniture ----
  const vOverlap = (a: ResolvedFurniture, b: ResolvedFurniture) =>
    a.elevation < b.elevation + b.size[2] && b.elevation < a.elevation + a.size[2];
  const roomOf = (f: ResolvedFurniture) => model.rooms.find(r => pointInPolygon(f.pos, r.polygon));

  for (const f of furn) {
    if (CATALOG[f.type].floorLayer) continue;
    const fp = furnitureFootprint(f, TOL);
    if (!roomOf(f)) issues.push({ level: 'error', msg: `${f.id} center ${fmt(f.pos)} is outside every room` });
    for (const w of model.walls) {
      if (f.elevation >= (w.height ?? model.ceilingHeight)) continue;
      if (convexOverlap(fp, wallFootprint(w))) issues.push({ level: 'error', msg: `${f.id} intersects wall ${w.id}` });
    }
  }
  for (let i = 0; i < furn.length; i++) for (let j = i + 1; j < furn.length; j++) {
    const a = furn[i], b = furn[j];
    const ca = CATALOG[a.type], cb = CATALOG[b.type];
    if (ca.floorLayer || cb.floorLayer || !vOverlap(a, b)) continue;
    if (ca.overlapOk?.includes(b.type) || cb.overlapOk?.includes(a.type)) continue;
    if (convexOverlap(furnitureFootprint(a, TOL), furnitureFootprint(b, TOL)))
      issues.push({ level: 'error', msg: `${a.id} overlaps ${b.id}` });
  }

  // ---- door swings & passage clearance ----
  for (const o of model.openings) {
    const w = walls.get(o.wall);
    if (!w || o.kind === 'window') continue;
    const { head } = openingDefaults(o);
    const swings = o.kind === 'door' || o.kind === 'doubleDoor';
    const into = openingSide(model, w, o);
    const zones: [Vec2[], string][] = swings
      ? [[doorZone(w, o, into, o.kind === 'doubleDoor' ? o.width / 2 : o.width), 'swing'], [doorZone(w, o, -into as 1 | -1, 0.5), 'passage']]
      : [[doorZone(w, o, 1, 0.5), 'passage'], [doorZone(w, o, -1, 0.5), 'passage']];
    for (const [zone, what] of zones) for (const f of furn) {
      if (CATALOG[f.type].floorLayer || f.elevation >= head) continue;
      if (convexOverlap(zone, furnitureFootprint(f, TOL))) issues.push({ level: 'warn', msg: `${f.id} blocks ${what} of ${o.id}` });
    }
  }

  // ---- front clearance (things you need to stand/sit in front of) ----
  const NEEDS_FRONT: Partial<Record<string, number>> = {
    wardrobe: 0.6, counter: 0.7, counterSink: 0.7, counterCooktop: 0.7, fridge: 0.7, dishwasher: 0.7, washingMachine: 0.6,
    toilet: 0.5, bathroomSink: 0.5, sofa: 0.4, sofaChaise: 0.4, armchair: 0.4, bookshelf: 0.5, dresser: 0.6, tvUnit: 0.3, tallUnit: 0.7,
  };
  const KITCHEN_RUN = new Set(['counter', 'counterSink', 'counterCooktop', 'dishwasher', 'fridge', 'tallUnit', 'washingMachine']);
  for (const f of furn) {
    const need = NEEDS_FRONT[f.type];
    if (!need) continue;
    const off = rotate([0, f.size[1] / 2 + need / 2], f.rot);
    const zone = rectCorners([f.pos[0] + off[0], f.pos[1] + off[1]], f.size[0] - 0.1, need - 0.04, f.rot);
    for (const w of model.walls) if (convexOverlap(zone, wallFootprint(w)))
      issues.push({ level: 'warn', msg: `${f.id}: less than ${need}m free in front (wall ${w.id}) — check rot?` });
    for (const g of furn) {
      if (g === f || CATALOG[g.type].floorLayer || g.elevation > 1.2) continue;
      if (KITCHEN_RUN.has(f.type) && KITCHEN_RUN.has(g.type)) continue; // L-shaped runs meet at corners
      if (CATALOG[g.type].overlapOk || f.type === 'sofa' || f.type === 'sofaChaise' || f.type === 'armchair') continue; // seating faces coffee tables
      if (convexOverlap(zone, furnitureFootprint(g, TOL))) issues.push({ level: 'warn', msg: `${f.id}: less than ${need}m free in front (${g.id})` });
    }
  }

  // ---- rooms ----
  const rooms = model.rooms.map(r => {
    const b = bbox(r.polygon);
    return {
      id: r.id, name: r.name, area: r2(polygonArea(r.polygon)),
      bbox: `x ${r2(b.minX)}..${r2(b.maxX)}, y ${r2(b.minY)}..${r2(b.maxY)} (${r2(b.maxX - b.minX)}×${r2(b.maxY - b.minY)})`,
      furniture: furn.filter(f => pointInPolygon(f.pos, r.polygon)).map(f => f.id),
    };
  });
  for (let i = 0; i < model.rooms.length; i++) for (let j = i + 1; j < model.rooms.length; j++) {
    const a = model.rooms[i], b = model.rooms[j];
    if (a.polygon.some(p => pointInPolygon(p, b.polygon)) || b.polygon.some(p => pointInPolygon(p, a.polygon)))
      issues.push({ level: 'warn', msg: `rooms ${a.id} and ${b.id} overlap` });
  }
  return { rooms, totalArea: r2(rooms.reduce((s, r) => s + r.area, 0)), issues: dedupe(issues) };
}

const fmt = (v: Vec2) => `[${r2(v[0])}, ${r2(v[1])}]`;
function dedupe(issues: Issue[]) {
  const s = new Set<string>();
  return issues.filter(i => (s.has(i.msg) ? false : (s.add(i.msg), true)));
}

export function formatReport(rep: CheckReport, title: string, diff?: ModelDiff): string {
  const lines: string[] = [`# ${title}`, ''];
  if (diff) {
    lines.push('## Changes vs parent');
    for (const [k, d] of Object.entries(diff)) {
      const parts = [d.added.length && `+${d.added.join(', +')}`, d.removed.length && `-${d.removed.join(', -')}`, d.changed.length && `~${d.changed.join(', ~')}`].filter(Boolean);
      if (parts.length) lines.push(`${k}: ${parts.join('  ')}`);
    }
    lines.push('');
  }
  lines.push(`## Rooms (total ${rep.totalArea} m² usable)`);
  for (const r of rep.rooms) lines.push(`${r.id.padEnd(14)} ${r.name.padEnd(16)} ${String(r.area).padStart(6)} m²  ${r.bbox}${r.furniture.length ? `  [${r.furniture.join(', ')}]` : ''}`);
  lines.push('');
  const e = rep.issues.filter(i => i.level === 'error'), w = rep.issues.filter(i => i.level === 'warn'), n = rep.issues.filter(i => i.level === 'info');
  lines.push(`## Issues: ${e.length} errors, ${w.length} warnings, ${n.length} info`);
  for (const i of [...e, ...w, ...n]) lines.push(`${i.level.toUpperCase().padEnd(5)} ${i.msg}`);
  return lines.join('\n');
}

/** Fast collision test for live editor feedback: does this furniture hit a wall or another piece? */
export function furnitureCollides(model: FlatModel, item: import('./types').Furniture): boolean {
  const f = resolveFurniture(item);
  if (CATALOG[f.type].floorLayer) return false;
  const fp = furnitureFootprint(f, TOL);
  for (const w of model.walls) {
    if (f.elevation >= (w.height ?? model.ceilingHeight)) continue;
    if (convexOverlap(fp, wallFootprint(w))) return true;
  }
  for (const other of model.furniture) {
    if (other.id === f.id) continue;
    const g = resolveFurniture(other);
    const cg = CATALOG[g.type], cf = CATALOG[f.type];
    if (cg.floorLayer || cf.overlapOk?.includes(g.type) || cg.overlapOk?.includes(f.type)) continue;
    if (!(f.elevation < g.elevation + g.size[2] && g.elevation < f.elevation + f.size[2])) continue;
    if (convexOverlap(fp, furnitureFootprint(g, TOL))) return true;
  }
  return false;
}
