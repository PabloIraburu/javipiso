import * as THREE from 'three';
import type { ResolvedFurniture } from '../core/catalog';
import type { FurnitureType } from '../core/types';

// Placeholder furniture built from primitives.
// Local frame: origin = footprint center on the floor, X = width, Z = depth (+Z = front), Y = up.

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts }));
  return mats.get(key)!;
}

const shade = (hex: string, f: number) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return '#' + c.getHexString();
};

type B = (g: THREE.Group, W: number, D: number, H: number, color: string) => void;

/** Box with bottom at y. */
function box(g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, color: string | THREE.Material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.005), Math.max(h, 0.005), Math.max(d, 0.005)), typeof color === 'string' ? mat(color) : color);
  m.position.set(x, y + h / 2, z);
  g.add(m);
  return m;
}
function cyl(g: THREE.Group, r: number, h: number, x: number, y: number, z: number, color: string, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(color));
  m.position.set(x, y + h / 2, z);
  g.add(m);
  return m;
}
function legs(g: THREE.Group, W: number, D: number, h: number, t: number, color: string, inset = 0.04) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, t, h, t, sx * (W / 2 - inset - t / 2), 0, sz * (D / 2 - inset - t / 2), color);
}
function table(g: THREE.Group, W: number, D: number, H: number, color: string) {
  box(g, W, 0.04, D, 0, H - 0.04, 0, color);
  legs(g, W, D, H - 0.04, 0.05, shade(color, 0.7));
}
function cabinet(g: THREE.Group, W: number, D: number, H: number, color: string, top = '#9a948a') {
  box(g, W - 0.02, 0.1, D - 0.06, 0, 0, -0.03, '#555');
  box(g, W, H - 0.14, D - 0.02, 0, 0.1, -0.01, color);
  box(g, W + 0.01, 0.04, D, 0, H - 0.04, 0, top);
}
function doors(g: THREE.Group, W: number, D: number, y0: number, h: number, n: number, color = '#777') {
  for (let i = 1; i < n; i++) box(g, 0.006, h, 0.006, -W / 2 + (W * i) / n, y0, D / 2 + 0.002, color);
}

const seat = (g: THREE.Group, W: number, D: number, H: number, color: string, arms: boolean) => {
  const arm = arms ? Math.min(0.18, W * 0.12) : 0;
  box(g, W, 0.12, D, 0, 0.06, 0, shade(color, 0.6)); // plinth
  box(g, W - 2 * arm, 0.25, D - 0.2, 0, 0.18, 0.1, color); // seat cushion
  box(g, W, H - 0.18, 0.2, 0, 0.18, -D / 2 + 0.1, shade(color, 0.9)); // back
  if (arms) for (const s of [-1, 1]) box(g, arm, 0.45, D, s * (W / 2 - arm / 2), 0.18, 0, shade(color, 0.9));
};

const BUILDERS: Record<FurnitureType, B> = {
  bedDouble: (g, W, D, H, c) => {
    box(g, W, 0.3, D, 0, 0, 0, shade(c, 0.7));
    box(g, W - 0.04, H - 0.3, D - 0.08, 0, 0.3, 0.02, '#f6f3ee');
    box(g, W - 0.02, 0.06, D * 0.62, 0, H, D * 0.18, c); // duvet
    for (const s of W > 1.2 ? [-1, 1] : [0]) box(g, W > 1.2 ? W / 2 - 0.15 : W - 0.2, 0.12, 0.35, s * (W / 4), H, -D / 2 + 0.3, '#ffffff');
    box(g, W + 0.04, 1.0, 0.06, 0, 0, -D / 2 - 0.03 + 0.06, shade(c, 0.6)); // headboard
  },
  bedSingle: (g, W, D, H, c) => BUILDERS.bedDouble(g, W, D, H, c),
  nightstand: (g, W, D, H, c) => { box(g, W, H, D, 0, 0, 0, c); doors(g, W, D, H * 0.5, 0.005, 1); box(g, W - 0.04, 0.005, 0.005, 0, H * 0.55, D / 2 + 0.002, '#555'); },
  wardrobe: (g, W, D, H, c) => { box(g, W, H, D, 0, 0, 0, c); doors(g, W, D, 0.05, H - 0.1, Math.max(2, Math.round(W / 0.5))); },
  dresser: (g, W, D, H, c) => { box(g, W, H, D, 0, 0, 0, c); for (let i = 1; i < 4; i++) box(g, W - 0.04, 0.006, 0.006, 0, (H * i) / 4, D / 2 + 0.002, '#555'); },
  desk: (g, W, D, H, c) => table(g, W, D, H, c),
  officeChair: (g, W, D, H, c) => {
    cyl(g, W * 0.4, 0.05, 0, 0, 0, '#333');
    cyl(g, 0.03, 0.4, 0, 0.05, 0, '#333');
    box(g, W * 0.8, 0.08, D * 0.8, 0, 0.45, 0, c);
    box(g, W * 0.75, H - 0.55, 0.06, 0, 0.55, -D * 0.38, c);
  },
  sofa: (g, W, D, H, c) => seat(g, W, D, H, c, true),
  armchair: (g, W, D, H, c) => seat(g, W, D, H, c, true),
  sofaChaise: (g, W, D, H, c) => {
    const back = 0.95;
    const sub = new THREE.Group();
    seat(sub, W, back, H, c, true);
    sub.position.z = -D / 2 + back / 2;
    g.add(sub);
    const cw = Math.min(0.9, W * 0.35);
    box(g, cw, 0.12, D - back, W / 2 - cw / 2, 0.06, back / 2, shade(c, 0.6));
    box(g, cw - 0.18, 0.25, D - back, W / 2 - cw / 2 - 0.09 + 0.09, 0.18, back / 2, c);
  },
  coffeeTable: (g, W, D, H, c) => { box(g, W, 0.05, D, 0, H - 0.05, 0, c); box(g, W - 0.1, 0.03, D - 0.1, 0, 0.1, 0, shade(c, 0.85)); legs(g, W, D, H - 0.05, 0.04, shade(c, 0.6), 0.02); },
  tvUnit: (g, W, D, H, c) => {
    box(g, W, H, D, 0, 0, 0, c);
    doors(g, W, D, 0.03, H - 0.06, 3);
    const tw = Math.min(1.4, W * 0.8);
    box(g, 0.25, 0.04, 0.2, 0, H, 0, '#222');
    box(g, tw, tw * 0.56, 0.04, 0, H + 0.1, 0, '#1b1b1d');
  },
  bookshelf: (g, W, D, H, c) => {
    box(g, W, H, 0.02, 0, 0, -D / 2 + 0.01, shade(c, 0.8));
    for (const s of [-1, 1]) box(g, 0.025, H, D, s * (W / 2 - 0.0125), 0, 0, c);
    const n = Math.max(3, Math.round(H / 0.38));
    for (let i = 0; i <= n; i++) box(g, W - 0.05, 0.025, D, 0, Math.min(i * (H / n), H - 0.025), 0, c);
    for (let i = 0; i < n; i++) box(g, W * 0.6, H / n * 0.55, D * 0.7, -W * 0.1, i * (H / n) + 0.025, 0, ['#8b5e5e', '#5e7a8b', '#8b835e', '#6b8b5e'][i % 4]);
  },
  rug: (g, W, D, _H, c) => { box(g, W, 0.012, D, 0, 0, 0, c); },
  plant: (g, W, _D, H, c) => {
    cyl(g, W * 0.3, H * 0.3, 0, 0, 0, '#b07a5a');
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(W * 0.5, 1), mat(c, { flatShading: true }));
    s.position.y = H * 0.3 + W * 0.45;
    s.scale.y = (H * 0.7) / W;
    g.add(s);
  },
  diningTable: (g, W, D, H, c) => table(g, W, D, H, c),
  roundTable: (g, W, _D, H, c) => { cyl(g, W / 2, 0.04, 0, H - 0.04, 0, c, 32); cyl(g, 0.04, H - 0.04, 0, 0, 0, shade(c, 0.6)); cyl(g, 0.22, 0.03, 0, 0, 0, shade(c, 0.6)); },
  chair: (g, W, D, H, c) => {
    legs(g, W, D, 0.43, 0.035, shade(c, 0.7), 0.02);
    box(g, W, 0.04, D, 0, 0.43, 0, c);
    box(g, W, H - 0.47, 0.04, 0, 0.47, -D / 2 + 0.02, c);
  },
  stool: (g, W, _D, H, c) => { cyl(g, W / 2, 0.05, 0, H - 0.05, 0, c); cyl(g, 0.03, H - 0.05, 0, 0, 0, '#444'); cyl(g, W * 0.4, 0.02, 0, 0, 0, '#444'); },
  counter: (g, W, D, H, c) => { cabinet(g, W, D, H, c); doors(g, W, D, 0.12, H - 0.2, Math.max(1, Math.round(W / 0.5))); },
  counterSink: (g, W, D, H, c) => {
    cabinet(g, W, D, H, c);
    doors(g, W, D, 0.12, H - 0.2, 2);
    box(g, W * 0.7, 0.01, D * 0.6, 0, H, 0.02, '#b8c0c6');
    box(g, 0.03, 0.25, 0.03, 0, H, -D / 2 + 0.08, '#c0c0c0');
  },
  counterCooktop: (g, W, D, H, c) => {
    cabinet(g, W, D, H, c);
    box(g, W - 0.04, 0.4, 0.01, 0, 0.3, D / 2 - 0.005, '#222'); // oven door
    box(g, W * 0.9, 0.01, D * 0.85, 0, H, 0, '#151515');
  },
  upperCabinet: (g, W, D, H, c) => { box(g, W, H, D, 0, 0, 0, c); doors(g, W, D, 0.02, H - 0.04, Math.max(1, Math.round(W / 0.5))); },
  fridge: (g, W, D, H, c) => { box(g, W, H, D, 0, 0, 0, c); box(g, W - 0.02, 0.006, 0.006, 0, H * 0.62, D / 2 + 0.002, '#666'); box(g, 0.02, 0.4, 0.03, W / 2 - 0.06, H * 0.68, D / 2 + 0.015, '#888'); },
  tallUnit: (g, W, D, H, c) => { box(g, W, H, D, 0, 0, 0, c); doors(g, W, D, 0.05, H - 0.1, Math.max(1, Math.round(W / 0.5))); box(g, W - 0.02, 0.006, 0.006, 0, H * 0.45, D / 2 + 0.002, '#777'); },
  dishwasher: (g, W, D, H, c) => { cabinet(g, W, D, H, c); box(g, W - 0.04, 0.03, 0.02, 0, H - 0.15, D / 2, '#777'); },
  washingMachine: (g, W, D, H, c) => {
    box(g, W, H, D, 0, 0, 0, c);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.3, W * 0.3, 0.03, 32), mat('#556070'));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, H * 0.45, D / 2 + 0.01);
    g.add(ring);
  },
  island: (g, W, D, H, c) => {
    box(g, W - 0.04, 0.1, D - 0.35, 0, 0, 0.13, '#555');
    box(g, W - 0.04, H - 0.14, D - 0.3, 0, 0.1, 0.13, c);
    box(g, W, 0.04, D, 0, H - 0.04, 0, '#9a948a');
    doors(g, W, D, 0.12, H - 0.2, Math.max(2, Math.round(W / 0.6)));
  },
  toilet: (g, W, D, H, c) => {
    box(g, W, H - 0.4, 0.18, 0, 0.4, -D / 2 + 0.09, c); // tank
    const bowl = cyl(g, W / 2, 0.4, 0, 0, D * 0.12, c);
    bowl.scale.z = (D * 0.75) / W;
  },
  bathtub: (g, W, D, H, c) => {
    box(g, W, H, D, 0, 0, 0, c);
    box(g, W - 0.12, 0.01, D - 0.12, 0, H, 0, '#cfe3ee');
  },
  showerTray: (g, W, D, H, c) => {
    box(g, W, H, D, 0, 0, 0, c);
    box(g, 0.01, 2.0, D, -W / 2 + 0.005, H, 0, mat('#bfe3f5', { transparent: true, opacity: 0.25 }));
  },
  bathroomSink: (g, W, D, H, c) => {
    box(g, W, H - 0.15, D, 0, 0, 0, shade(c, 0.85));
    box(g, W, 0.15, D, 0, H - 0.15, 0, c);
    box(g, W * 0.6, 0.01, D * 0.55, 0, H, 0.02, '#cfe3ee');
    box(g, W * 0.8, 0.6, 0.02, 0, H + 0.3, -D / 2 + 0.01, mat('#cfe3ee', { metalness: 0.6, roughness: 0.15 }));
  },
  box: (g, W, D, H, c) => { box(g, W, H, D, 0, 0, 0, c); },
};

export function buildFurniture(f: ResolvedFurniture): THREE.Group {
  const g = new THREE.Group();
  const [W, D, H] = f.size;
  BUILDERS[f.type](g, W, D, H, f.color);
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(f.pos[0], f.elevation, f.pos[1]);
  // Plan rot is clockwise (seen from above); three.js Y rotation is counter-clockwise.
  g.rotation.y = -(f.rot * Math.PI) / 180;
  g.name = f.id;
  g.userData = { furniture: f.id };
  return g;
}
