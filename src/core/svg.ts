import { CATALOG, resolveFurniture } from './catalog';
import { at, bbox, furnitureFootprint, openingDefaults, polygonArea, openingSide, polygonCentroid, r2, solidIntervals, wallFootprint } from './geometry';
import type { ModelDiff } from './reform';
import type { FlatModel, Opening, RoomType, Vec2, Wall } from './types';

const PX = 100; // svg units per meter
const ROOM_FILL: Record<RoomType, string> = {
  bedroom: '#f3ead8', living: '#f6e3c8', kitchen: '#e3eef3', bathroom: '#dfeaf0', hall: '#efefea',
  balcony: '#e4eadc', storage: '#e8e3dc', office: '#efe6d6', other: '#eeeeee',
};
const C = { wall: '#222', add: '#1a9e3a', remove: '#d62b2b', change: '#1f6fd6' };

const pts = (p: Vec2[]) => p.map(([x, y]) => `${r2(x * PX)},${r2(y * PX)}`).join(' ');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export interface PlanOptions {
  title?: string;
  /** Diff vs parent: highlights added/removed/changed elements. */
  diff?: ModelDiff;
  /** Parent model, used to draw removed walls/furniture as ghosts. */
  parent?: FlatModel;
  furnitureLabels?: boolean;
}

export function renderPlanSvg(model: FlatModel, opts: PlanOptions = {}): string {
  const { diff, parent } = opts;
  const all = [...model.walls, ...(parent?.walls ?? [])].flatMap(w => wallFootprint(w));
  const b = bbox(all);
  const pad = 0.9;
  const x0 = Math.floor(b.minX - pad), y0 = Math.floor(b.minY - pad - 0.4), x1 = Math.ceil(b.maxX + pad), y1 = Math.ceil(b.maxY + pad);
  const W = (x1 - x0) * PX, H = (y1 - y0) * PX;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0 * PX} ${y0 * PX} ${W} ${H}" width="${W * 1.6}" height="${H * 1.6}" font-family="Helvetica, Arial, sans-serif">`);
  out.push(`<rect x="${x0 * PX}" y="${y0 * PX}" width="${W}" height="${H}" fill="#fff"/>`);

  // 1m grid + rulers (meters) so coordinates can be read off the image.
  for (let x = x0; x <= x1; x++) {
    out.push(`<line x1="${x * PX}" y1="${y0 * PX}" x2="${x * PX}" y2="${y1 * PX}" stroke="#e6e6e6" stroke-width="1"/>`);
    out.push(`<text x="${x * PX + 3}" y="${y0 * PX + 14}" font-size="13" fill="#999">${x}</text>`);
  }
  for (let y = y0; y <= y1; y++) {
    out.push(`<line x1="${x0 * PX}" y1="${y * PX}" x2="${x1 * PX}" y2="${y * PX}" stroke="#e6e6e6" stroke-width="1"/>`);
    out.push(`<text x="${x0 * PX + 3}" y="${y * PX - 3}" font-size="13" fill="#999">${y}</text>`);
  }
  if (opts.title) out.push(`<text x="${(x0 + 0.5) * PX}" y="${(y0 + 0.55) * PX}" font-size="30" font-weight="bold" fill="#333">${esc(opts.title)}</text>`);

  // Rooms
  for (const r of model.rooms) {
    const st = diff?.room.added.includes(r.id) || diff?.room.changed.includes(r.id) ? `stroke="${C.change}" stroke-width="3" stroke-dasharray="10 6"` : '';
    out.push(`<polygon points="${pts(r.polygon)}" fill="${ROOM_FILL[r.type]}" ${st}/>`);
  }

  // Furniture (under walls)
  // Draw order: floor-layer items (rugs) first, then by elevation.
  const furn = model.furniture.map(resolveFurniture)
    .sort((p, q) => Number(!CATALOG[p.type].floorLayer) - Number(!CATALOG[q.type].floorLayer) || p.elevation - q.elevation);
  const ghostFurn = parent && diff ? parent.furniture.filter(f => diff.furniture.removed.includes(f.id)).map(resolveFurniture) : [];
  for (const f of ghostFurn) out.push(`<polygon points="${pts(furnitureFootprint(f))}" fill="none" stroke="${C.remove}" stroke-width="2" stroke-dasharray="6 4"/>`);
  for (const f of furn) {
    const fp = furnitureFootprint(f);
    const stroke = diff?.furniture.added.includes(f.id) ? C.add : diff?.furniture.changed.includes(f.id) ? C.change : '#555';
    const sw = stroke === '#555' ? 1.5 : 3;
    // Elevated items (upper cabinets) drawn dashed & translucent.
    const style = f.elevation > 1 ? 'fill-opacity="0.35" stroke-dasharray="5 4"' : 'fill-opacity="0.7"';
    out.push(`<polygon points="${pts(fp)}" fill="${f.color}" ${style} stroke="${stroke}" stroke-width="${sw}"/>`);
    // Front edge marker (corners 2→3 are the +y local edge = front).
    out.push(`<line x1="${fp[2][0] * PX}" y1="${fp[2][1] * PX}" x2="${fp[3][0] * PX}" y2="${fp[3][1] * PX}" stroke="${stroke}" stroke-width="${sw + 3}"/>`);
    if (opts.furnitureLabels !== false) {
      const fs = Math.max(9, Math.min(14, Math.min(f.size[0], f.size[1]) * 28));
      out.push(`<text x="${f.pos[0] * PX}" y="${f.pos[1] * PX}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle" fill="#222">${esc(f.label)}</text>`);
    }
  }

  // Ghost removed walls
  if (parent && diff) for (const w of parent.walls.filter(w => diff.wall.removed.includes(w.id)))
    out.push(`<polygon points="${pts(wallFootprint(w))}" fill="${C.remove}" fill-opacity="0.25" stroke="${C.remove}" stroke-width="2" stroke-dasharray="8 5"/>`);

  // Walls with openings
  const byWall = new Map<string, Opening[]>();
  for (const o of model.openings) byWall.set(o.wall, [...(byWall.get(o.wall) ?? []), o]);
  for (const w of model.walls) {
    const color = diff?.wall.added.includes(w.id) ? C.add : diff?.wall.changed.includes(w.id) ? C.change : C.wall;
    const low = w.height !== undefined && w.height < model.ceilingHeight;
    for (const [s, e] of solidIntervals(w, byWall.get(w.id) ?? []))
      out.push(`<polygon points="${pts(wallFootprint(w, s, e))}" fill="${low ? '#888' : color}" ${low ? `stroke="${color}" stroke-width="2"` : ''}/>`);
    for (const o of byWall.get(w.id) ?? []) out.push(drawOpening(model, w, o, diff));
  }

  // Room labels on top
  for (const r of model.rooms) {
    const c = polygonCentroid(r.polygon);
    const bb = bbox(r.polygon);
    out.push(`<text x="${c[0] * PX}" y="${c[1] * PX - 8}" font-size="17" font-weight="bold" text-anchor="middle" fill="#333" stroke="#fff" stroke-width="4" paint-order="stroke">${esc(r.name)}</text>`);
    out.push(`<text x="${c[0] * PX}" y="${c[1] * PX + 12}" font-size="13" text-anchor="middle" fill="#555" stroke="#fff" stroke-width="3" paint-order="stroke">${r2(polygonArea(r.polygon))} m² · ${r2(bb.maxX - bb.minX)}×${r2(bb.maxY - bb.minY)}</text>`);
    out.push(`<text x="${c[0] * PX}" y="${c[1] * PX + 28}" font-size="11" text-anchor="middle" fill="#888" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(r.id)}</text>`);
  }

  // Legend
  if (diff) {
    const ly = (y1 - 0.25) * PX;
    out.push(`<text x="${(x0 + 0.3) * PX}" y="${ly}" font-size="16"><tspan fill="${C.add}">■ added</tspan>  <tspan fill="${C.remove}">■ removed</tspan>  <tspan fill="${C.change}">■ changed</tspan></text>`);
  }
  out.push('</svg>');
  return out.join('\n');
}

function drawOpening(model: FlatModel, w: Wall, o: Opening, diff?: ModelDiff): string {
  const color = diff?.opening.added.includes(o.id) ? C.add : diff?.opening.changed.includes(o.id) ? C.change : '#333';
  const s = o.offset - o.width / 2, e = o.offset + o.width / 2, h = w.thickness / 2;
  const P = (v: Vec2) => `${r2(v[0] * PX)},${r2(v[1] * PX)}`;
  const parts: string[] = [];
  if (o.kind === 'window') {
    parts.push(`<polygon points="${pts([at(w, s, -h), at(w, e, -h), at(w, e, h), at(w, s, h)])}" fill="#fff" stroke="${color}" stroke-width="1.5"/>`);
    parts.push(`<polyline points="${P(at(w, s, 0))} ${P(at(w, e, 0))}" stroke="#6aa9d8" stroke-width="3"/>`);
    return parts.join('');
  }
  if (o.kind === 'opening') {
    for (const t of [s, e]) parts.push(`<polyline points="${P(at(w, t, -h))} ${P(at(w, t, h))}" stroke="${color}" stroke-width="1" stroke-dasharray="3 3"/>`);
    return parts.join('');
  }
  const side = openingSide(model, w, o);
  if (o.kind === 'slidingDoor') {
    parts.push(`<polyline points="${P(at(w, s, side * h * 0.3))} ${P(at(w, o.offset + 0.05, side * h * 0.3))}" stroke="${color}" stroke-width="4" fill="none"/>`);
    parts.push(`<polyline points="${P(at(w, o.offset - 0.05, -side * h * 0.3))} ${P(at(w, e, -side * h * 0.3))}" stroke="${color}" stroke-width="4" fill="none"/>`);
    return parts.join('');
  }
  const leaves: { hinge: number; tip: number }[] = o.kind === 'doubleDoor'
    ? [{ hinge: s, tip: o.offset }, { hinge: e, tip: o.offset }]
    : openingDefaults(o).hinge === 'start' ? [{ hinge: s, tip: e }] : [{ hinge: e, tip: s }];
  for (const { hinge, tip } of leaves) {
    const r = Math.abs(tip - hinge);
    const H = at(w, hinge, side * h), open = at(w, hinge, side * (h + r)), closed = at(w, tip, side * h);
    // Sweep direction: decide by cross product sign so the arc stays on the room side.
    const v1 = [open[0] - H[0], open[1] - H[1]], v2 = [closed[0] - H[0], closed[1] - H[1]];
    const sweep = v1[0] * v2[1] - v1[1] * v2[0] > 0 ? 1 : 0;
    parts.push(`<line x1="${H[0] * PX}" y1="${H[1] * PX}" x2="${open[0] * PX}" y2="${open[1] * PX}" stroke="${color}" stroke-width="2.5"/>`);
    parts.push(`<path d="M ${P(open)} A ${r * PX} ${r * PX} 0 0 ${sweep} ${P(closed)}" fill="none" stroke="${color}" stroke-width="1" stroke-dasharray="4 3"/>`);
  }
  return parts.join('');
}
