import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { resolveFurniture } from '../core/catalog';
import { at, bbox, openingDefaults, openingSide, polygonArea, polygonCentroid, solidIntervals, wallFootprint, wallFrame } from '../core/geometry';
import type { ModelDiff } from '../core/reform';
import type { FlatModel, Opening, RoomType, Vec2, Wall } from '../core/types';
import { buildFurniture, mat } from './furniture3d';

const FLOOR: Record<RoomType, string> = {
  bedroom: '#d9bf9a', living: '#d4b48a', office: '#d9bf9a', kitchen: '#e2e0da', bathroom: '#dfe6ea',
  hall: '#d4b48a', balcony: '#c9c4ba', storage: '#d0c8bc', other: '#d0d0d0',
};
const WALL = '#f3f0ea';
const DIFF = { add: '#4cc46a', remove: '#e04848', change: '#4a8fe0' };

export interface SceneOptions {
  diff?: ModelDiff;
  parent?: FlatModel;
  /** Clip walls at this height (cutaway / dollhouse view). */
  cut?: number;
  labels?: boolean;
  /** Ids of walls/openings/rooms to draw highlighted (editor selection). */
  highlight?: Set<string>;
}
const HIGHLIGHT = '#ffc94a';
const pickMat = new THREE.MeshBasicMaterial({ visible: false });

/** Box spanning a wall-aligned segment [s,e] (along w) between heights y0..y1. */
function segmentBox(w: Wall, s: number, e: number, y0: number, y1: number, material: THREE.Material, thickness = w.thickness) {
  const { dir } = wallFrame(w);
  const c = at(w, (s + e) / 2);
  const m = new THREE.Mesh(new THREE.BoxGeometry(e - s, y1 - y0, thickness), material);
  m.position.set(c[0], (y0 + y1) / 2, c[1]);
  m.rotation.y = Math.atan2(-dir[1], dir[0]);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function wallMaterial(color: string) {
  return mat(color, { roughness: 0.95 });
}

function buildWall(model: FlatModel, w: Wall, openings: Opening[], o: SceneOptions): THREE.Group {
  const g = new THREE.Group();
  g.name = w.id;
  g.userData.wall = w.id;
  const H = Math.min(w.height ?? model.ceilingHeight, o.cut ?? Infinity);
  const color = o.highlight?.has(w.id) ? HIGHLIGHT
    : o.diff?.wall.added.includes(w.id) ? DIFF.add : o.diff?.wall.changed.includes(w.id) ? DIFF.change : WALL;
  const m = wallMaterial(color);
  for (const [s, e] of solidIntervals(w, openings)) g.add(segmentBox(w, s, e, 0, H, m));
  for (const op of openings) {
    // Each opening gets its own group so the editor can pick it.
    const og = new THREE.Group();
    og.userData.opening = op.id;
    g.add(og);
    const hl = o.highlight?.has(op.id);
    const om = hl ? wallMaterial(HIGHLIGHT) : m;
    const s = op.offset - op.width / 2, e = op.offset + op.width / 2;
    const { sill, head } = openingDefaults(op);
    if (head < H) og.add(segmentBox(w, s, e, head, H, om));
    if (op.kind === 'window') {
      if (sill > 0) og.add(segmentBox(w, s, e, 0, Math.min(sill, H), om));
      if (sill < H) {
        og.add(segmentBox(w, s, e, sill, Math.min(head, H), mat(hl ? HIGHLIGHT : '#a9d4ee', { transparent: true, opacity: hl ? 0.6 : 0.3, roughness: 0.1 }), 0.02));
        og.add(segmentBox(w, s, e, sill - 0.02, sill, mat('#ffffff'), w.thickness + 0.04)); // sill board
      }
    } else if (op.kind !== 'opening') {
      og.add(buildDoorLeaves(model, w, op, Math.min(head, H), hl));
    }
    // Invisible volume so even an empty opening (hueco) can be clicked.
    og.add(segmentBox(w, s, e, 0, Math.max(0.3, Math.min(head, H)), pickMat, w.thickness + 0.06));
    if (hl && op.kind === 'opening') og.add(segmentBox(w, s, e, 0, 0.03, wallMaterial(HIGHLIGHT), w.thickness + 0.02));
  }
  return g;
}

function buildDoorLeaves(model: FlatModel, w: Wall, op: Opening, head: number, highlight = false): THREE.Group {
  const g = new THREE.Group();
  const leafMat = mat(highlight ? HIGHLIGHT : '#c8a77e');
  const s = op.offset - op.width / 2, e = op.offset + op.width / 2, h = w.thickness / 2;
  if (op.kind === 'slidingDoor') {
    g.add(segmentBox(w, s, op.offset + 0.05, 0, head - 0.02, leafMat, 0.04));
    return g;
  }
  const side = openingSide(model, w, op);
  const leaves = op.kind === 'doubleDoor' ? [s, e] : [openingDefaults(op).hinge === 'start' ? s : e];
  const r = op.kind === 'doubleDoor' ? op.width / 2 : op.width;
  for (const hinge of leaves) {
    // Leaf open at 90°, perpendicular to the wall, on the opensInto side.
    const a = at(w, hinge, side * h), b = at(w, hinge, side * (h + r));
    const leafWall: Wall = { id: 'leaf', a, b, thickness: 0.04 };
    g.add(segmentBox(leafWall, 0, r, 0, head - 0.02, leafMat, 0.04));
  }
  return g;
}

function floorMesh(poly: Vec2[], color: string, y = 0) {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat(color, { roughness: 0.9 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

export function buildScene(model: FlatModel, o: SceneOptions = {}) {
  const root = new THREE.Group();
  const all = model.walls.flatMap(w => wallFootprint(w));
  const b = bbox(all);
  const center = new THREE.Vector3((b.minX + b.maxX) / 2, 0, (b.minY + b.maxY) / 2);
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY);

  // Ground slab under the flat
  const slab = floorMesh([[b.minX - 0.3, b.minY - 0.3], [b.maxX + 0.3, b.minY - 0.3], [b.maxX + 0.3, b.maxY + 0.3], [b.minX - 0.3, b.maxY + 0.3]], '#8f9aa3', -0.02); // cool slate, contrasts with warm walls
  root.add(slab);

  for (const r of model.rooms) {
    const f = floorMesh(r.polygon, o.highlight?.has(r.id) ? '#f3dc9b' : FLOOR[r.type], 0.001);
    f.name = `floor:${r.id}`;
    f.userData.room = r.id;
    root.add(f);
    if (o.labels) {
      const el = document.createElement('div');
      el.className = 'room-label';
      el.innerHTML = `<b>${r.name}</b><span>${polygonArea(r.polygon).toFixed(1).replace('.', ',')} m²</span>`;
      const c = polygonCentroid(r.polygon);
      const lbl = new CSS2DObject(el);
      lbl.position.set(c[0], 0.05, c[1]);
      root.add(lbl);
    }
  }

  const byWall = new Map<string, Opening[]>();
  for (const op of model.openings) byWall.set(op.wall, [...(byWall.get(op.wall) ?? []), op]);
  for (const w of model.walls) root.add(buildWall(model, w, byWall.get(w.id) ?? [], o));

  for (const f of model.furniture.map(resolveFurniture)) {
    const g = buildFurniture(f);
    root.add(g);
    const tint = o.diff?.furniture.added.includes(f.id) ? DIFF.add : o.diff?.furniture.changed.includes(f.id) ? DIFF.change : undefined;
    if (tint) {
      const helper = new THREE.BoxHelper(g, tint);
      (helper.material as THREE.LineBasicMaterial).linewidth = 2;
      root.add(helper);
    }
  }

  // Ghosts of removed elements
  if (o.diff && o.parent) {
    const ghost = mat(DIFF.remove, { transparent: true, opacity: 0.28, depthWrite: false });
    for (const w of o.parent.walls.filter(w => o.diff!.wall.removed.includes(w.id))) {
      const { L } = wallFrame(w);
      root.add(segmentBox(w, -w.thickness / 2, L + w.thickness / 2, 0, Math.min(w.height ?? model.ceilingHeight, o.cut ?? Infinity), ghost));
    }
    for (const f of o.parent.furniture.filter(f => o.diff!.furniture.removed.includes(f.id)).map(resolveFurniture)) {
      const g = new THREE.Mesh(new THREE.BoxGeometry(f.size[0], f.size[2], f.size[1]), mat(DIFF.remove, { wireframe: true }));
      g.position.set(f.pos[0], f.elevation + f.size[2] / 2, f.pos[1]);
      g.rotation.y = -(f.rot * Math.PI) / 180;
      root.add(g);
    }
  }

  return { root, center, size, bbox: b };
}

export function addLights(scene: THREE.Scene, center: THREE.Vector3, size: number) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfc6b8, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4e6, 1.8);
  sun.position.set(center.x + size * 0.35, size * 1.2, center.z + size * 0.55);
  sun.target.position.copy(center);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const s = size * 0.8;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 0.1, far: size * 4 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
}
