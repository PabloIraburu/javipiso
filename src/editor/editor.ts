import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { CATALOG, resolveFurniture } from '../core/catalog';
import { checkModel, furnitureCollides } from '../core/check';
import { clampOffset, moveEndpoint, nearestWall, round, setWallLength, snapPoint, translateWall, uid } from '../core/edit';
import { at, len, openingSide, polygonArea, polygonCentroid, wallFrame } from '../core/geometry';
import { diffModels } from '../core/reform';
import { detectRooms } from '../core/rooms';
import { normalizeWalls } from '../core/walls';
import type { FlatModel, Furniture, FurnitureType, Opening, OpeningKind, RoomType, Structural, Vec2, Wall } from '../core/types';
import { buildFurniture, mat } from '../viewer/furniture3d';
import { registry } from '../viewer/registry';
import { Stage } from '../viewer/stage';
import { CATEGORIES, FURNITURE, OPENINGS, ROOM_TYPES, STRUCTURAL, nameOf, translateIssue, type Category } from './i18n';
import { Store, type DocKey } from './store';

type Mode = 'view' | 'build' | 'furnish';
type Tool =
  | { kind: 'select' }
  | { kind: 'wall'; start?: Vec2 }
  | { kind: 'opening'; okind: OpeningKind }
  | { kind: 'place'; ftype: FurnitureType; rot: number };
type Sel = { kind: 'wall' | 'opening' | 'furniture' | 'room'; id: string } | null;
interface DragBase { start: FlatModel; moved: boolean; x: number; y: number }
type Drag =
  | (DragBase & { kind: 'furniture'; id: string; grab: Vec2; pos?: Vec2; rot?: number })
  | (DragBase & { kind: 'wall'; id: string; from: Vec2 })
  | (DragBase & { kind: 'endpoint'; id: string; end: 'a' | 'b' })
  | (DragBase & { kind: 'opening'; id: string })
  | (DragBase & { kind: 'locked' });

type WallView = 'full' | 'half' | 'low';
const CUT: Record<WallView, number | undefined> = { full: undefined, half: 1.2, low: 0.4 };

/** Furniture that naturally goes against a wall (back to the wall). */
const MAGNET = new Set<FurnitureType>([
  'bedDouble', 'bedSingle', 'nightstand', 'wardrobe', 'dresser', 'desk', 'sofa', 'sofaChaise', 'tvUnit', 'bookshelf',
  'counter', 'counterSink', 'counterCooktop', 'upperCabinet', 'fridge', 'tallUnit', 'dishwasher', 'washingMachine',
  'toilet', 'bathtub', 'bathroomSink', 'showerTray',
]);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const cm = (m: number) => Math.round(m * 100);
const fmtM = (m: number) => `${m.toFixed(2).replace('.', ',')} m`;
const fmtM2 = (m: number) => `${m.toFixed(1).replace('.', ',')} m²`;
const isTyping = () => ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName ?? '');

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem('javipiso:prefs') ?? '{}'); } catch { return {}; }
}

export class Editor {
  store = new Store();
  stage = new Stage($('stage'));
  doc: DocKey = this.store.current;
  model!: FlatModel;
  ref!: FlatModel;
  mode: Mode = 'view';
  tool: Tool = { kind: 'select' };
  sel: Sel = null;
  drag: Drag | null = null;
  preview: FlatModel | null = null;
  history: string[] = [];
  future: string[] = [];
  walls: WallView = 'full';
  magnet = true;
  showChanges = false;
  newWallThickness = 0.1;
  category: Category = 'Salón';
  search = '';
  private selGroup = new THREE.Group();
  private ghostGroup = new THREE.Group();
  private ghostFurniture?: THREE.Object3D;
  private rebuildQueued = false;
  private checkTimer = 0;

  constructor() {
    this.stage.overlay.add(this.selGroup, this.ghostGroup);
    const p = loadPrefs();
    if (typeof p.magnet === 'boolean') this.magnet = p.magnet;
    if (p.category && CATEGORIES.includes(p.category)) this.category = p.category;
    this.bindTop();
    this.bindStage();
    this.bindKeys();
    if (this.store.fresh) {
      // First visit: start in a personal design (current flat with furniture), not in the base plan.
      const start = registry.furnished ? 'furnished' : 'base';
      this.doc = `des:${this.store.create('Mi diseño', start).id}`;
    }
    this.load(this.doc);
    this.setMode(p.mode === 'build' || p.mode === 'furnish' ? p.mode : 'view');
    if (!this.store.persistent) this.toast('Tu navegador no permite guardar: usa «Exportar» para no perder tus diseños.', 8000);
    if (!p.helpSeen) { this.help(); this.savePrefs({ helpSeen: true }); }
  }

  private savePrefs(extra: Record<string, unknown> = {}) {
    try {
      const cur = loadPrefs();
      localStorage.setItem('javipiso:prefs', JSON.stringify({ ...cur, mode: this.mode, magnet: this.magnet, category: this.category, ...extra }));
    } catch { /* ignore */ }
  }

  // ───────────── Documents ─────────────

  load(k: DocKey) {
    if (!this.store.exists(k)) k = 'base';
    this.doc = k;
    this.store.current = k;
    try {
      this.model = this.store.model(k);
      this.ref = this.store.reference(k);
    } catch (e) {
      this.toast(`No se pudo abrir el diseño: ${String(e)}`, 8000);
      this.doc = 'base';
      this.model = this.store.model('base');
      this.ref = this.store.reference('base');
    }
    this.history = [];
    this.future = [];
    this.sel = null;
    this.setTool({ kind: 'select' });
    this.refreshDocs();
    this.rebuild();
    this.refreshPanels();
  }

  /** Apply an edit: recompute rooms if walls changed, record undo, save, redraw. */
  commit(next: FlatModel, opts: { walls?: boolean } = {}) {
    if (opts.walls) {
      next = normalizeWalls(next);
      next.rooms = detectRooms(next, this.model.rooms);
    }
    this.history.push(JSON.stringify(this.model));
    if (this.history.length > 200) this.history.shift();
    this.future = [];
    this.apply(next);
  }

  private apply(next: FlatModel) {
    this.model = next;
    const was = this.doc;
    this.doc = this.store.commit(this.doc, next);
    if (was !== this.doc) {
      this.ref = this.store.reference(this.doc);
      this.refreshDocs();
      this.toast('Las ideas no se modifican: he creado una copia en «Mis diseños» con tus cambios.', 6000);
    }
    if (this.sel && !this.exists(this.sel)) this.sel = null;
    this.preview = null;
    this.rebuild();
    this.refreshPanels();
  }

  undo() {
    const prev = this.history.pop();
    if (!prev) return this.toast('Nada que deshacer');
    this.future.push(JSON.stringify(this.model));
    this.apply(JSON.parse(prev));
  }
  redo() {
    const next = this.future.pop();
    if (!next) return this.toast('Nada que rehacer');
    this.history.push(JSON.stringify(this.model));
    this.apply(JSON.parse(next));
  }

  /** Facade walls can't be moved in designs; only when correcting the current plan. */
  private get locked(): Set<string> {
    return this.doc === 'base' ? new Set() : new Set(this.model.walls.filter(w => w.exterior).map(w => w.id));
  }
  private isLocked(wallId: string) { return this.locked.has(wallId); }
  private lockedMsg() { this.toast('Las paredes exteriores (fachada) no se pueden mover ni quitar. Solo se corrigen desde «Plano actual».', 5000); }

  private exists(s: NonNullable<Sel>) {
    const list = { wall: this.model.walls, opening: this.model.openings, furniture: this.model.furniture, room: this.model.rooms }[s.kind];
    return (list as { id: string }[]).some(x => x.id === s.id);
  }

  // ───────────── Mode / tool / selection ─────────────

  setMode(m: Mode) {
    this.mode = m;
    this.stage.exitWalk();
    this.stage.setEditing(m !== 'view');
    this.walls = m === 'view' ? 'full' : 'half';
    this.sel = null;
    this.setTool({ kind: 'select' });
    document.querySelectorAll<HTMLButtonElement>('#modes button').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
    document.body.dataset.mode = m;
    this.savePrefs();
    this.refreshViewbar();
    this.refreshLeft();
    this.rebuild();
    this.refreshPanels();
  }

  setTool(t: Tool) {
    this.tool = t;
    this.clearGhost();
    if (t.kind === 'place') {
      const f = this.newFurniture(t.ftype, [0, 0], t.rot);
      this.ghostFurniture = ghostify(buildFurniture(resolveFurniture(f)));
      this.ghostFurniture.visible = false;
      this.ghostGroup.add(this.ghostFurniture);
    }
    if (t.kind !== 'select') this.sel = null;
    this.refreshLeft();
    this.refreshHint();
    this.refreshSelection();
  }

  select(s: Sel) {
    this.sel = s;
    this.rebuild(); // highlight
    this.refreshPanels();
  }

  // ───────────── Rendering ─────────────

  rebuild() {
    if (this.rebuildQueued) return;
    this.rebuildQueued = true;
    requestAnimationFrame(() => {
      this.rebuildQueued = false;
      const m = this.preview ?? this.model;
      const highlight = new Set<string>();
      if (this.sel && this.sel.kind !== 'furniture') highlight.add(this.sel.id);
      const changes = this.showChanges ? { diff: diffModels(this.ref, m), parent: this.ref } : {};
      this.stage.build(m, { cut: CUT[this.walls], labels: true, highlight, ...changes });
      this.refreshSelection();
    });
  }

  private wallTop() { return Math.min(this.model.ceilingHeight, CUT[this.walls] ?? Infinity); }

  /** Selection box, wall handles and length label. */
  refreshSelection() {
    disposeChildren(this.selGroup);
    const m = this.preview ?? this.model;
    if (!this.sel) return;
    if (this.sel.kind === 'furniture') {
      const obj = this.stage.findObject(this.sel.id);
      const f = m.furniture.find(x => x.id === this.sel!.id);
      if (obj && f) this.selGroup.add(new THREE.BoxHelper(obj, furnitureCollides(m, f) ? 0xe04848 : 0xffb300));
    }
    if (this.sel.kind === 'wall') {
      const w = m.walls.find(x => x.id === this.sel!.id);
      if (!w) return;
      const y = this.wallTop() + 0.02;
      if (!this.isLocked(w.id)) for (const end of ['a', 'b'] as const) {
        const h = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 12), mat('#ffb300', { emissive: '#7a5200' }));
        h.position.set(w[end][0], y, w[end][1]);
        h.userData.handle = { id: w.id, end };
        this.selGroup.add(h);
      }
      this.selGroup.add(label(fmtM(len(w.a, w.b)), at(w, len(w.a, w.b) / 2), y + 0.25));
    }
  }

  private clearGhost() {
    disposeChildren(this.ghostGroup);
    this.ghostFurniture = undefined;
  }

  // ───────────── Pointer interaction ─────────────

  private bindStage() {
    const el = this.stage.renderer.domElement;
    el.addEventListener('pointerdown', e => this.onDown(e));
    el.addEventListener('pointermove', e => this.onMove(e));
    el.addEventListener('pointerup', e => this.onUp(e));
    el.addEventListener('dblclick', () => { if (this.tool.kind === 'wall') this.setTool({ kind: 'select' }); });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  private onDown(e: PointerEvent) {
    if (e.button !== 0 || this.mode === 'view' || this.stage.walking) return;
    const p = this.stage.floorPoint(e);
    if (!p) return;
    const t = this.tool;
    if (t.kind === 'wall') return this.wallClick(p, e.altKey);
    if (t.kind === 'opening') return this.placeOpening(p, t.okind);
    if (t.kind === 'place') return this.placeFurniture(e.shiftKey);

    const hit = this.stage.pick(e, this.mode === 'build' ? ['handle', 'opening', 'wall', 'room'] : ['furniture']);
    if (!hit) return this.select(null);
    const base = { start: this.model, moved: false, x: e.clientX, y: e.clientY };
    this.stage.renderer.domElement.setPointerCapture(e.pointerId);
    if (hit.kind === 'handle') {
      this.drag = { ...base, kind: 'endpoint', id: hit.id, end: hit.data!.end as 'a' | 'b' };
      return;
    }
    this.select({ kind: hit.kind as NonNullable<Sel>['kind'], id: hit.id });
    if (hit.kind === 'furniture') {
      const f = this.model.furniture.find(x => x.id === hit.id)!;
      const fp = this.stage.floorPoint(e) ?? f.pos;
      this.drag = { ...base, kind: 'furniture', id: hit.id, grab: [fp[0] - f.pos[0], fp[1] - f.pos[1]] };
    } else if (hit.kind === 'wall') {
      this.drag = this.isLocked(hit.id) ? { ...base, kind: 'locked' } : { ...base, kind: 'wall', id: hit.id, from: p };
    }
    else if (hit.kind === 'opening') this.drag = { ...base, kind: 'opening', id: hit.id };
  }

  private onMove(e: PointerEvent) {
    const p = this.stage.floorPoint(e);
    if (!p) return;
    const d = this.drag;
    if (d) {
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      d.moved = true;
      if (d.kind === 'locked') { this.drag = null; return this.lockedMsg(); }
      if (d.kind === 'furniture') return this.dragFurniture(d, p, e.altKey);
      if (d.kind === 'wall') {
        const delta: Vec2 = [round(p[0] - d.from[0], 0.05), round(p[1] - d.from[1], 0.05)];
        this.preview = translateWall(d.start, d.id, delta, this.locked);
      } else if (d.kind === 'endpoint') {
        const w = d.start.walls.find(x => x.id === d.id)!;
        const joint = w[d.end];
        // Snap against walls that don't share the dragged corner.
        const others = { ...d.start, walls: d.start.walls.filter(x => len(x.a, joint) > 0.07 && len(x.b, joint) > 0.07) };
        const s = snapPoint(others, p, { from: d.end === 'a' ? w.b : w.a, free: e.altKey });
        this.preview = moveEndpoint(d.start, d.id, d.end, s.p, this.locked);
      } else if (d.kind === 'opening') {
        const o = d.start.openings.find(x => x.id === d.id)!;
        const nw = nearestWall(d.start, p, 0.8);
        if (!nw || nw.L < o.width + 0.05) return;
        const offset = clampOffset(nw.wall, o, nw.t);
        const moved: Opening = { ...o, wall: nw.wall.id, offset };
        if (this.openingFits(d.start, moved)) {
          const m = structuredClone(d.start);
          m.openings = m.openings.map(x => (x.id === o.id ? moved : x));
          this.preview = m;
        }
      }
      this.rebuild();
      return;
    }
    this.hover(e, p);
  }

  private onUp(e: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    if (this.stage.renderer.domElement.hasPointerCapture(e.pointerId)) this.stage.renderer.domElement.releasePointerCapture(e.pointerId);
    if (!d?.moved) return;
    if (d.kind === 'furniture') {
      if (!d.pos) return;
      const m = structuredClone(this.model);
      m.furniture = m.furniture.map(f => (f.id === d.id ? { ...f, pos: d.pos!, rot: d.rot ?? f.rot } : f));
      this.commit(m);
    } else if (this.preview) {
      const next = this.preview;
      this.preview = null;
      this.commit(next, { walls: d.kind !== 'opening' });
    }
  }

  private dragFurniture(d: Extract<Drag, { kind: 'furniture' }>, p: Vec2, free: boolean) {
    const f = this.model.furniture.find(x => x.id === d.id)!;
    let pos: Vec2 = [round(p[0] - d.grab[0], 0.05), round(p[1] - d.grab[1], 0.05)];
    let rot = f.rot ?? 0;
    if (this.magnet && !free) {
      const mg = this.magnetize({ ...f, pos });
      if (mg) ({ pos, rot } = mg);
    }
    d.pos = pos;
    d.rot = rot;
    const obj = this.stage.findObject(d.id);
    if (obj) {
      obj.position.set(pos[0], obj.position.y, pos[1]);
      obj.rotation.y = -(rot * Math.PI) / 180;
    }
    disposeChildren(this.selGroup);
    if (obj) this.selGroup.add(new THREE.BoxHelper(obj, furnitureCollides(this.model, { ...f, pos, rot }) ? 0xe04848 : 0xffb300));
  }

  /** Snap furniture back-to-wall when close to one. */
  magnetize(f: Furniture): { pos: Vec2; rot: number } | null {
    if (!MAGNET.has(f.type)) return null;
    const r = resolveFurniture(f);
    const nw = nearestWall(this.model, f.pos, r.size[1] / 2 + 0.4);
    if (!nw || nw.t < 0 || nw.t > nw.L) return null;
    const { normal } = wallFrame(nw.wall);
    const n: Vec2 = [normal[0] * nw.side, normal[1] * nw.side];
    const off = nw.wall.thickness / 2 + r.size[1] / 2 + 0.005;
    const rot = ((Math.round((Math.atan2(-n[0], n[1]) * 180) / Math.PI) % 360) + 360) % 360;
    return { pos: [round(nw.q[0] + n[0] * off, 0.005), round(nw.q[1] + n[1] * off, 0.005)], rot };
  }

  private hover(e: PointerEvent, p: Vec2) {
    const el = this.stage.renderer.domElement;
    const t = this.tool;
    if (this.mode === 'view') { el.style.cursor = ''; return; }
    if (t.kind === 'place' && this.ghostFurniture) {
      let f = this.newFurniture(t.ftype, [round(p[0], 0.05), round(p[1], 0.05)], t.rot);
      if (this.magnet && !e.altKey) { const mg = this.magnetize(f); if (mg) f = { ...f, ...mg }; }
      const g = this.ghostFurniture;
      g.visible = true;
      g.position.set(f.pos[0], resolveFurniture(f).elevation, f.pos[1]);
      g.rotation.y = -((f.rot ?? 0) * Math.PI) / 180;
      g.userData.pending = f;
      tintGhost(g, furnitureCollides(this.model, f));
      el.style.cursor = 'copy';
      return;
    }
    if (t.kind === 'wall') {
      disposeChildren(this.ghostGroup);
      const s = snapPoint(this.model, p, { from: t.start, free: e.altKey });
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 10), mat(s.kind === 'endpoint' || s.kind === 'wall' ? '#2e9d57' : '#3a7bd5'));
      marker.position.set(s.p[0], 0.1, s.p[1]);
      this.ghostGroup.add(marker);
      if (t.start && len(t.start, s.p) > 0.02) {
        const w: Wall = { id: 'ghost', a: t.start, b: s.p, thickness: this.newWallThickness };
        this.ghostGroup.add(wallGhost(w, 0.5, '#3a7bd5'));
        this.ghostGroup.add(label(fmtM(len(t.start, s.p)), at(w, len(w.a, w.b) / 2), 0.9));
      }
      el.style.cursor = 'crosshair';
      return;
    }
    if (t.kind === 'opening') {
      disposeChildren(this.ghostGroup);
      const nw = nearestWall(this.model, p, 0.6);
      const width = OPENINGS[t.okind].width;
      if (nw && nw.L >= width + 0.05) {
        const offset = clampOffset(nw.wall, { width }, nw.t);
        const ok = this.openingFits(this.model, { id: 'ghost', wall: nw.wall.id, kind: t.okind, offset, width });
        const g = wallGhost({ id: 'g', a: at(nw.wall, offset - width / 2), b: at(nw.wall, offset + width / 2), thickness: nw.wall.thickness + 0.06 },
          t.okind === 'window' ? 2.2 : 2.1, ok ? '#2e9d57' : '#e04848');
        this.ghostGroup.add(g);
        el.style.cursor = ok ? 'copy' : 'not-allowed';
      } else el.style.cursor = 'crosshair';
      return;
    }
    const hit = this.stage.pick(e, this.mode === 'build' ? ['handle', 'opening', 'wall', 'room'] : ['furniture']);
    el.style.cursor = !hit ? '' : hit.kind === 'room' ? 'pointer' : hit.kind === 'wall' && this.isLocked(hit.id) ? 'not-allowed' : 'grab';
  }

  // ───────────── Creating things ─────────────

  private wallClick(p: Vec2, free: boolean) {
    const t = this.tool as Extract<Tool, { kind: 'wall' }>;
    const s = snapPoint(this.model, p, { from: t.start, free });
    if (!t.start) { t.start = s.p; this.refreshHint(); return; }
    if (len(t.start, s.p) < 0.1) return;
    const w: Wall = { id: uid('pared'), a: t.start, b: s.p, thickness: this.newWallThickness, structural: 'no' };
    const m = structuredClone(this.model);
    m.walls.push(w);
    this.commit(m, { walls: true });
    // Landing on an existing wall/corner closes the run; otherwise keep drawing from here.
    t.start = s.kind === 'endpoint' || s.kind === 'wall' ? undefined : s.p;
    this.refreshHint();
  }

  private openingFits(m: FlatModel, o: Opening) {
    return !m.openings.some(x => x.id !== o.id && x.wall === o.wall && Math.abs(x.offset - o.offset) < (x.width + o.width) / 2 + 0.05);
  }

  private placeOpening(p: Vec2, kind: OpeningKind) {
    const nw = nearestWall(this.model, p, 0.6);
    const width = OPENINGS[kind].width;
    if (!nw) return this.toast('Haz clic encima de una pared');
    if (nw.L < width + 0.05) return this.toast('La pared es demasiado corta para esto');
    const o: Opening = { id: uid(kind === 'window' ? 'ventana' : 'puerta'), wall: nw.wall.id, kind, offset: clampOffset(nw.wall, { width }, nw.t), width };
    if (kind === 'door' || kind === 'doubleDoor') Object.assign(o, { swing: nw.side, hinge: 'start' });
    if (!this.openingFits(this.model, o)) return this.toast('Ahí ya hay una puerta o ventana');
    const m = structuredClone(this.model);
    m.openings.push(o);
    this.setTool({ kind: 'select' });
    this.commit(m);
    this.select({ kind: 'opening', id: o.id });
  }

  private newFurniture(type: FurnitureType, pos: Vec2, rot: number): Furniture {
    return { id: uid(type), type, pos, rot };
  }

  private placeFurniture(keepGoing: boolean) {
    const f = this.ghostFurniture?.userData.pending as Furniture | undefined;
    if (!f) return;
    const m = structuredClone(this.model);
    m.furniture.push({ ...f, id: uid(f.type) });
    const id = m.furniture[m.furniture.length - 1].id;
    if (!keepGoing) this.setTool({ kind: 'select' });
    this.commit(m);
    if (!keepGoing) this.select({ kind: 'furniture', id });
  }

  // ───────────── Editing selection ─────────────

  private updateItem<K extends 'walls' | 'openings' | 'furniture' | 'rooms'>(coll: K, id: string, patch: Partial<FlatModel[K][number]>, walls = false) {
    const m = structuredClone(this.model);
    (m[coll] as { id: string }[]) = (m[coll] as { id: string }[]).map(x => (x.id === id ? { ...x, ...patch } : x));
    this.commit(m, { walls });
  }

  deleteSelection() {
    const s = this.sel;
    if (!s) return;
    const m = structuredClone(this.model);
    if (s.kind === 'furniture') m.furniture = m.furniture.filter(f => f.id !== s.id);
    else if (s.kind === 'opening') m.openings = m.openings.filter(o => o.id !== s.id);
    else if (s.kind === 'wall') {
      const w = m.walls.find(x => x.id === s.id)!;
      if (this.isLocked(w.id)) return this.lockedMsg();
      if (w.exterior && !confirm('Es una pared de FACHADA. Quitarla requiere licencia y proyecto. ¿Quitarla igualmente en el diseño?')) return;
      if (!w.exterior && (w.structural === 'yes' || w.structural === 'likely') && !confirm('Esta pared podría ser un MURO DE CARGA. Antes de tirarla de verdad hay que consultar a un técnico. ¿Quitarla en el diseño?')) return;
      m.walls = m.walls.filter(x => x.id !== s.id);
      m.openings = m.openings.filter(o => o.wall !== s.id);
    } else return;
    this.sel = null;
    this.commit(m, { walls: s.kind === 'wall' });
  }

  rotateSelection(deg: number) {
    if (this.tool.kind === 'place') {
      this.tool.rot = (((this.tool.rot + deg) % 360) + 360) % 360;
      return;
    }
    if (this.sel?.kind !== 'furniture') return;
    const f = this.model.furniture.find(x => x.id === this.sel!.id)!;
    this.updateItem('furniture', f.id, { rot: ((((f.rot ?? 0) + deg) % 360) + 360) % 360 });
  }

  duplicateSelection() {
    if (this.sel?.kind !== 'furniture') return;
    const f = this.model.furniture.find(x => x.id === this.sel!.id)!;
    const copy: Furniture = { ...structuredClone(f), id: uid(f.type), pos: [f.pos[0] + 0.3, f.pos[1] + 0.3], builtIn: undefined };
    const m = structuredClone(this.model);
    m.furniture.push(copy);
    this.commit(m);
    this.select({ kind: 'furniture', id: copy.id });
  }

  nudge(dx: number, dy: number) {
    if (this.sel?.kind !== 'furniture') return;
    const f = this.model.furniture.find(x => x.id === this.sel!.id)!;
    this.updateItem('furniture', f.id, { pos: [round(f.pos[0] + dx, 0.01), round(f.pos[1] + dy, 0.01)] });
  }

  // ───────────── Keyboard ─────────────

  private bindKeys() {
    addEventListener('keydown', e => {
      if (isTyping() || this.stage.walking) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? this.redo() : this.undo(); }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); return this.redo(); }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); return this.duplicateSelection(); }
      if (e.key === 'Escape') { if (this.tool.kind !== 'select') this.setTool({ kind: 'select' }); else this.select(null); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return this.deleteSelection(); }
      if (e.key === 'r' || e.key === 'R') return this.rotateSelection(e.shiftKey ? 15 : 90);
      if (e.key === 'q' || e.key === 'Q') return this.stage.orbit(-45);
      if (e.key === 'e' || e.key === 'E') return this.stage.orbit(45);
      const step = e.shiftKey ? 0.01 : 0.05;
      const arrows: Record<string, Vec2> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (arrows[e.key] && this.sel?.kind === 'furniture') { e.preventDefault(); this.nudge(...arrows[e.key]); }
    });
  }

  // ───────────── Top bar ─────────────

  private bindTop() {
    $('doc').addEventListener('change', e => this.load((e.target as HTMLSelectElement).value as DocKey));
    document.querySelectorAll<HTMLButtonElement>('#modes button').forEach(b => (b.onclick = () => this.setMode(b.dataset.mode as Mode)));
    $('btn-undo').onclick = () => this.undo();
    $('btn-redo').onclick = () => this.redo();
    $('btn-new').onclick = () => this.newDesign();
    $('btn-dup').onclick = () => this.duplicateDoc();
    $('btn-rename').onclick = () => this.renameDoc();
    $('btn-delete').onclick = () => this.deleteDoc();
    $('btn-export').onclick = () => this.exportDoc();
    $('btn-import').onclick = () => $<HTMLInputElement>('file').click();
    $<HTMLInputElement>('file').onchange = e => this.importDoc(e);
    $('btn-help').onclick = () => this.help();
  }

  refreshDocs() {
    const s = this.store;
    const opt = (k: string, t: string) => `<option value="${esc(k)}"${k === this.doc ? ' selected' : ''}>${esc(t)}</option>`;
    $('doc').innerHTML =
      `<optgroup label="Mi piso">${opt('base', '🏠 Plano actual')}</optgroup>` +
      `<optgroup label="Mis diseños">${s.data.designs.length ? s.data.designs.map(d => opt(`des:${d.id}`, `✏️ ${d.title}`)).join('') : '<option disabled>(todavía ninguno)</option>'}</optgroup>` +
      `<optgroup label="Ideas (se copian al editarlas)">${s.templates().map(t => opt(`tpl:${t.id}`, `💡 ${t.title}`)).join('')}</optgroup>`;
    const isDesign = this.doc.startsWith('des:');
    $<HTMLButtonElement>('btn-rename').disabled = !isDesign;
    $<HTMLButtonElement>('btn-delete').disabled = this.doc.startsWith('tpl:');
    $('btn-delete').title = this.doc === 'base' ? 'Deshacer todas las correcciones del plano actual' : 'Borrar este diseño';
    const banner = $('banner');
    banner.hidden = this.doc !== 'base' || this.mode === 'view';
    banner.textContent = 'Estás corrigiendo el plano actual: los cambios se aplican a todos los diseños hechos a partir de él.';
  }

  private async newDesign() {
    const opts = [['base', 'El plano actual'], ...this.store.templates().map(t => [t.id, `Idea: ${t.title}`])];
    const r = await this.form('Nuevo diseño', [
      { name: 'title', label: 'Nombre', value: `Mi diseño ${this.store.data.designs.length + 1}` },
      { name: 'parent', label: 'Empezar a partir de', options: opts, value: 'base' },
    ], 'Crear');
    if (!r) return;
    const d = this.store.create(r.title.trim() || 'Mi diseño', r.parent);
    this.load(`des:${d.id}`);
    if (this.mode === 'view') this.setMode('furnish');
  }

  private duplicateDoc() {
    const k = this.doc;
    const d = this.store.design(k);
    const parent = d ? d.parent : k.startsWith('tpl:') ? k.slice(4) : 'base';
    const copy = this.store.create(`${this.store.title(k)} (copia)`, parent, d ? structuredClone(d.ops) : []);
    this.load(`des:${copy.id}`);
    this.toast('Copia creada en «Mis diseños»');
  }

  private async renameDoc() {
    const r = await this.form('Cambiar nombre', [{ name: 'title', label: 'Nombre', value: this.store.title(this.doc) }], 'Guardar');
    if (!r?.title.trim()) return;
    this.store.rename(this.doc, r.title.trim());
    this.refreshDocs();
  }

  private deleteDoc() {
    if (this.doc === 'base') {
      if (!this.store.data.baseFix.length) return this.toast('El plano no tiene correcciones');
      if (!confirm('¿Deshacer TODAS tus correcciones del plano actual y volver al original?')) return;
    } else if (!confirm(`¿Borrar el diseño «${this.store.title(this.doc)}»? No se puede deshacer (salvo que lo hayas exportado).`)) return;
    this.store.remove(this.doc);
    this.load(this.doc === 'base' ? 'base' : this.store.current);
  }

  private exportDoc() {
    const { filename, json } = this.store.exportJson(this.doc);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this.toast(`Descargado «${filename}». Puedes enviarlo o importarlo en otro ordenador.`);
  }

  private async importDoc(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      if (JSON.parse(text).kind === 'base-fix' && !confirm('Este archivo contiene correcciones del plano actual y sustituirá las tuyas. ¿Continuar?')) return;
      const k = this.store.importJson(text);
      this.load(k);
      this.toast('Diseño importado');
    } catch (err) {
      this.toast(`No se pudo importar: ${String(err)}`, 7000);
    }
  }

  // ───────────── Left panel (tools / catalog) ─────────────

  refreshLeft() {
    const el = $('left');
    if (this.mode === 'view') {
      const tpl = this.doc.startsWith('tpl:') ? registry[this.doc.slice(4)] : undefined;
      el.innerHTML = `
        <h2>${esc(this.store.title(this.doc))}</h2>
        ${tpl?.description ? `<p class="muted">${esc(tpl.description)}</p>` : ''}
        <p>Mira el piso desde cualquier ángulo. Para cambiar cosas usa <b>🧱 Construir</b> (paredes, puertas, ventanas) o <b>🛋 Amueblar</b>.</p>
        <button class="big" id="walk">🚶 Paseo virtual</button>
        <p class="muted small">En el paseo: W A S D o flechas para andar, ratón para mirar, Esc para salir.</p>`;
      $('walk').onclick = () => {
        const hall = this.model.rooms.find(r => r.type === 'hall') ?? this.model.rooms[0];
        this.stage.startWalk(polygonCentroid(hall.polygon));
      };
      return;
    }
    if (this.mode === 'build') {
      const t = this.tool;
      const btn = (active: boolean, attrs: string, icon: string, text: string) => `<button class="tool${active ? ' active' : ''}" ${attrs}><span>${icon}</span>${text}</button>`;
      el.innerHTML = `
        <h3>Herramientas</h3>
        ${btn(t.kind === 'select', 'data-tool="select"', '👆', 'Seleccionar y mover')}
        ${btn(t.kind === 'wall', 'data-tool="wall"', '🧱', 'Dibujar pared')}
        <label class="row small">Grosor pared nueva
          <select id="thick">${[[0.07, 'Tabique fino (7 cm)'], [0.1, 'Tabique (10 cm)'], [0.15, 'Pared gruesa (15 cm)'], [0.25, 'Muro (25 cm)']]
            .map(([v, n]) => `<option value="${v}"${v === this.newWallThickness ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <h3>Puertas y ventanas</h3>
        ${(Object.keys(OPENINGS) as OpeningKind[]).map(k => btn(t.kind === 'opening' && t.okind === k, `data-opening="${k}"`, OPENINGS[k].icon, OPENINGS[k].name)).join('')}
        <p class="muted small">Elige una y haz clic sobre una pared. Para moverla después, arrástrala a lo largo de la pared.</p>`;
      el.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(b => (b.onclick = () => this.setTool(b.dataset.tool === 'wall' ? { kind: 'wall' } : { kind: 'select' })));
      el.querySelectorAll<HTMLButtonElement>('[data-opening]').forEach(b => (b.onclick = () => this.setTool({ kind: 'opening', okind: b.dataset.opening as OpeningKind })));
      $<HTMLSelectElement>('thick').onchange = e => (this.newWallThickness = Number((e.target as HTMLSelectElement).value));
      return;
    }
    // furnish
    const q = this.search.trim().toLowerCase();
    const types = (Object.keys(FURNITURE) as FurnitureType[]).filter(t => (q ? FURNITURE[t].name.toLowerCase().includes(q) : FURNITURE[t].cat === this.category));
    const placing = this.tool.kind === 'place' ? this.tool.ftype : undefined;
    el.innerHTML = `
      <input id="search" type="search" placeholder="🔎 Buscar mueble…" value="${esc(this.search)}">
      <div class="chips">${CATEGORIES.map(c => `<button class="chip${!q && c === this.category ? ' active' : ''}" data-cat="${c}">${c}</button>`).join('')}</div>
      <div class="cards">${types.map(t => {
        const [w, d] = CATALOG[t].size;
        return `<button class="card${placing === t ? ' active' : ''}" data-type="${t}" title="Clic y luego clic en el plano para colocarlo">
          <span class="icon">${FURNITURE[t].icon}</span><span class="name">${FURNITURE[t].name}</span><span class="dims">${cm(w)}×${cm(d)} cm</span></button>`;
      }).join('') || '<p class="muted">Nada encontrado</p>'}</div>
      <label class="row small"><input type="checkbox" id="magnet"${this.magnet ? ' checked' : ''}> Pegar a las paredes automáticamente</label>`;
    const search = $<HTMLInputElement>('search');
    search.oninput = () => {
      this.search = search.value;
      const pos = search.selectionStart;
      this.refreshLeft();
      const s2 = $<HTMLInputElement>('search');
      s2.focus();
      s2.setSelectionRange(pos, pos);
    };
    el.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach(b => (b.onclick = () => { this.category = b.dataset.cat as Category; this.search = ''; this.savePrefs(); this.refreshLeft(); }));
    el.querySelectorAll<HTMLButtonElement>('[data-type]').forEach(b => (b.onclick = () => this.setTool({ kind: 'place', ftype: b.dataset.type as FurnitureType, rot: 0 })));
    $<HTMLInputElement>('magnet').onchange = e => { this.magnet = (e.target as HTMLInputElement).checked; this.savePrefs(); };
  }

  refreshHint() {
    const t = this.tool;
    let h = '';
    if (this.mode === 'view') h = 'Arrastra para girar · Rueda para acercar · Botón derecho para desplazar';
    else if (t.kind === 'wall') h = t.start ? 'Clic para terminar el tramo (sigue dibujando) · Doble clic o Esc para acabar · Alt: ángulo libre' : 'Clic donde empieza la pared · Se engancha a esquinas y paredes';
    else if (t.kind === 'opening') h = `Clic sobre una pared para poner la ${OPENINGS[t.okind].name.toLowerCase()} · Esc para cancelar`;
    else if (t.kind === 'place') h = 'Clic para colocar · R para girar · Mayús+clic para poner varios · Alt: sin imán · Esc para cancelar';
    else if (this.mode === 'build') h = 'Clic en una pared para seleccionarla, arrástrala para moverla · Arrastra los puntos amarillos para mover esquinas · Clic en el suelo para renombrar la habitación';
    else h = 'Arrastra un mueble para moverlo · R para girar · Supr para borrar · Ctrl+D duplicar · Flechas para afinar';
    $('hint').textContent = this.mode === 'view' ? h : `${h}   ·   Botón derecho: girar cámara · Q/E: girar 45° · Ctrl+Z: deshacer`;
  }

  // ───────────── View bar ─────────────

  refreshViewbar() {
    const el = $('viewbar');
    const wb = (v: WallView, t: string) => `<button data-walls="${v}" class="${this.walls === v ? 'active' : ''}">${t}</button>`;
    el.innerHTML = `
      <div class="seg"><button data-cam="iso" title="Vista 3D">🧊 3D</button><button data-cam="top" title="Vista desde arriba">⬇ Planta</button>
        <button data-orbit="-45" title="Girar (Q)">⟲</button><button data-orbit="45" title="Girar (E)">⟳</button></div>
      <div class="seg"><span>Paredes</span>${wb('full', 'Altas')}${wb('half', 'Medias')}${wb('low', 'Bajas')}</div>
      ${this.doc === 'base' ? '' : `<label class="seg"><input type="checkbox" id="changes"${this.showChanges ? ' checked' : ''}> Resaltar cambios</label>`}`;
    el.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach(b => (b.onclick = () => this.stage.preset(b.dataset.cam as 'iso' | 'top')));
    el.querySelectorAll<HTMLButtonElement>('[data-orbit]').forEach(b => (b.onclick = () => this.stage.orbit(Number(b.dataset.orbit))));
    el.querySelectorAll<HTMLButtonElement>('[data-walls]').forEach(b => (b.onclick = () => { this.walls = b.dataset.walls as WallView; this.refreshViewbar(); this.rebuild(); }));
    const ch = document.getElementById('changes') as HTMLInputElement | null;
    if (ch) ch.onchange = () => { this.showChanges = ch.checked; this.rebuild(); };
  }

  // ───────────── Right panel ─────────────

  refreshPanels() {
    this.refreshDocs();
    this.refreshViewbar();
    this.refreshHint();
    this.refreshProps();
    this.refreshSummary();
    clearTimeout(this.checkTimer);
    this.checkTimer = window.setTimeout(() => this.refreshIssues(), 150);
  }

  private refreshProps() {
    const el = $('props');
    const s = this.sel;
    const m = this.model;
    if (!s) {
      el.innerHTML = `<p class="muted">${this.mode === 'furnish' ? 'Elige un mueble del catálogo o haz clic en uno del piso.' : this.mode === 'build' ? 'Haz clic en una pared, puerta, ventana o suelo de una habitación.' : ''}</p>`;
      return;
    }
    const num = (id: string, label: string, value: number, extra = '') => `<label class="row">${label}<span><input type="number" id="${id}" value="${value}" ${extra}> cm</span></label>`;
    const on = (id: string, f: (v: string) => void) => {
      const i = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (i) i.onchange = () => f(i.value);
    };
    const click = (id: string, f: () => void) => { const b = document.getElementById(id); if (b) b.onclick = f; };

    if (s.kind === 'furniture') {
      const f = resolveFurniture(m.furniture.find(x => x.id === s.id)!);
      const info = FURNITURE[f.type];
      const hits = furnitureCollides(m, f);
      el.innerHTML = `
        <h2>${info.icon} ${esc(info.name)}</h2>
        ${f.builtIn ? '<p class="muted small">Elemento fijo del piso actual (de obra).</p>' : ''}
        ${hits ? '<p class="warn">⚠ Choca con una pared u otro mueble</p>' : ''}
        <label class="row">Etiqueta<input type="text" id="p-label" value="${esc(f.label)}"></label>
        ${num('p-w', 'Ancho', cm(f.size[0]), 'min="5" step="5"')}
        ${num('p-d', 'Fondo', cm(f.size[1]), 'min="1" step="5"')}
        ${num('p-h', 'Alto', cm(f.size[2]), 'min="1" step="5"')}
        ${num('p-elev', 'Altura desde el suelo', cm(f.elevation), 'min="0" step="5"')}
        <label class="row">Giro<span><input type="number" id="p-rot" value="${Math.round(f.rot)}" step="15"> °</span></label>
        <label class="row">Color<input type="color" id="p-color" value="${`#${new THREE.Color(f.color).getHexString()}`}"></label>
        <div class="btns"><button id="p-rl">⟲ Girar</button><button id="p-rr">⟳ Girar</button><button id="p-dup">⧉ Duplicar</button><button id="p-del" class="danger">🗑 Borrar</button></div>`;
      const set = (patch: Partial<Furniture>) => this.updateItem('furniture', f.id, patch);
      on('p-label', v => set({ label: v || undefined }));
      const size = (i: number) => (v: string) => { const sz = [...f.size] as [number, number, number]; sz[i] = Math.max(1, Number(v)) / 100; set({ size: sz }); };
      on('p-w', size(0)); on('p-d', size(1)); on('p-h', size(2));
      on('p-elev', v => set({ elevation: Math.max(0, Number(v)) / 100 }));
      on('p-rot', v => set({ rot: ((Number(v) % 360) + 360) % 360 }));
      on('p-color', v => set({ color: v }));
      click('p-rl', () => this.rotateSelection(-90));
      click('p-rr', () => this.rotateSelection(90));
      click('p-dup', () => this.duplicateSelection());
      click('p-del', () => this.deleteSelection());
    } else if (s.kind === 'wall') {
      const w = m.walls.find(x => x.id === s.id)!;
      const L = len(w.a, w.b);
      const st = w.structural ?? 'unknown';
      const lock = this.isLocked(w.id) ? 'disabled' : '';
      el.innerHTML = `
        <h2>🧱 Pared${w.exterior ? ' de fachada' : ''}</h2>
        ${lock ? '<p class="muted">🔒 Las paredes exteriores no se pueden mover, cambiar ni quitar en un diseño. Si su medida está mal, corrígela en «Plano actual».</p>' : w.exterior ? '<p class="warn">Pared de fachada: estás corrigiendo el plano actual.</p>' : ''}
        ${st === 'yes' || st === 'likely' ? '<p class="warn">⚠ Puede ser un muro de carga: consulta a un técnico antes de tocarla en la realidad.</p>' : ''}
        ${num('p-len', 'Longitud', cm(L), `min="10" step="5" ${lock}`)}
        ${num('p-th', 'Grosor', cm(w.thickness), `min="3" step="1" ${lock}`)}
        <label class="row">Altura<span><input type="number" id="p-hgt" value="${w.height ? cm(w.height) : ''}" placeholder="hasta el techo" step="5" ${lock}> cm</span></label>
        <label class="row">¿Muro de carga?<select id="p-st" ${lock}>${(Object.keys(STRUCTURAL) as Structural[]).map(k => `<option value="${k}"${k === st ? ' selected' : ''}>${STRUCTURAL[k]}</option>`).join('')}</select></label>
        ${lock ? '' : `<p class="muted small">Arrastra la pared para moverla: solo se mueve este tramo (las paredes se dividen donde se cruzan con otras). Arrastra los puntos amarillos para mover sus extremos. Una pared baja (p. ej. 110 cm) sirve de barra o murete.</p>
        <div class="btns"><button id="p-del" class="danger">🗑 Quitar pared</button></div>`}`;
      on('p-len', v => { if (Number(v) >= 10) this.commit(setWallLength(m, w.id, Number(v) / 100, this.locked), { walls: true }); });
      on('p-th', v => this.updateItem('walls', w.id, { thickness: Math.max(3, Number(v)) / 100 }, true));
      on('p-hgt', v => this.updateItem('walls', w.id, { height: v ? Math.max(10, Number(v)) / 100 : undefined }, true));
      on('p-st', v => this.updateItem('walls', w.id, { structural: v as Structural }));
      click('p-del', () => this.deleteSelection());
    } else if (s.kind === 'opening') {
      const o = m.openings.find(x => x.id === s.id)!;
      const w = m.walls.find(x => x.id === o.wall)!;
      const isWin = o.kind === 'window', swings = o.kind === 'door' || o.kind === 'doubleDoor';
      el.innerHTML = `
        <h2>${OPENINGS[o.kind].icon} ${OPENINGS[o.kind].name}</h2>
        <label class="row">Tipo<select id="p-kind">${(Object.keys(OPENINGS) as OpeningKind[]).map(k => `<option value="${k}"${k === o.kind ? ' selected' : ''}>${OPENINGS[k].name}</option>`).join('')}</select></label>
        ${num('p-w', 'Ancho', cm(o.width), 'min="40" step="5"')}
        ${isWin ? num('p-sill', 'Altura del alféizar', cm(o.sill ?? 0.9), 'min="0" step="5"') : ''}
        ${num('p-head', 'Altura superior', cm(o.head ?? (isWin ? 2.2 : 2.1)), 'min="50" step="5"')}
        ${swings ? '<div class="btns"><button id="p-flip">↔ Abrir hacia el otro lado</button>' + (o.kind === 'door' ? '<button id="p-hinge">⇄ Cambiar bisagra</button>' : '') + '</div>' : ''}
        <p class="muted small">Arrástrala para moverla por la pared (o a otra pared).</p>
        <div class="btns"><button id="p-del" class="danger">🗑 Quitar</button></div>`;
      const set = (patch: Partial<Opening>) => this.updateItem('openings', o.id, patch);
      on('p-kind', v => {
        const kind = v as OpeningKind;
        const patch: Partial<Opening> = { kind, width: Math.min(OPENINGS[kind].width, len(w.a, w.b) - 0.05) };
        if ((kind === 'door' || kind === 'doubleDoor') && o.swing === undefined && !o.opensInto) patch.swing = 1;
        const next = { ...o, ...patch };
        if (!this.openingFits(m, next)) return this.toast('No cabe: hay otra puerta o ventana al lado'), this.refreshProps();
        set({ ...patch, offset: clampOffset(w, next, o.offset) });
      });
      on('p-w', v => {
        const width = Math.max(0.4, Number(v) / 100);
        const next = { ...o, width, offset: clampOffset(w, { width }, o.offset) };
        if (width > len(w.a, w.b) - 0.05 || !this.openingFits(m, next)) return this.toast('No cabe en la pared'), this.refreshProps();
        set({ width, offset: next.offset });
      });
      on('p-sill', v => set({ sill: Math.max(0, Number(v)) / 100 }));
      on('p-head', v => set({ head: Math.max(0.5, Number(v)) / 100 }));
      click('p-flip', () => {
        set({ swing: openingSide(m, w, o) === 1 ? -1 : 1 });
      });
      click('p-hinge', () => set({ hinge: (o.hinge ?? 'start') === 'start' ? 'end' : 'start' }));
      click('p-del', () => this.deleteSelection());
    } else if (s.kind === 'room') {
      const r = m.rooms.find(x => x.id === s.id)!;
      el.innerHTML = `
        <h2>🏷 Habitación</h2>
        <label class="row">Nombre<input type="text" id="p-name" value="${esc(r.name)}"></label>
        <label class="row">Tipo<select id="p-type">${(Object.keys(ROOM_TYPES) as RoomType[]).map(k => `<option value="${k}"${k === r.type ? ' selected' : ''}>${ROOM_TYPES[k]}</option>`).join('')}</select></label>
        <p>Superficie: <b>${fmtM2(polygonArea(r.polygon))}</b></p>
        <p class="muted small">Las habitaciones se calculan solas a partir de las paredes. El tipo cambia el color del suelo.</p>`;
      on('p-name', v => this.updateItem('rooms', r.id, { name: v || r.name }));
      on('p-type', v => this.updateItem('rooms', r.id, { type: v as RoomType }));
    }
  }

  private refreshSummary() {
    const rooms = [...this.model.rooms].sort((a, b) => polygonArea(b.polygon) - polygonArea(a.polygon));
    const inside = rooms.filter(r => r.type !== 'balcony').reduce((s, r) => s + polygonArea(r.polygon), 0);
    const out = rooms.filter(r => r.type === 'balcony').reduce((s, r) => s + polygonArea(r.polygon), 0);
    const beds = rooms.filter(r => r.type === 'bedroom').length;
    $('summary').innerHTML = `
      <h3>Resumen</h3>
      <p><b>${fmtM2(inside)}</b> útiles${out ? ` + ${fmtM2(out)} de balcón` : ''} · ${beds} dormitorio${beds === 1 ? '' : 's'}</p>
      <ul class="rooms">${rooms.map(r => `<li data-room="${esc(r.id)}"><span>${esc(r.name)}</span><span>${fmtM2(polygonArea(r.polygon))}</span></li>`).join('')}</ul>`;
    $('summary').querySelectorAll<HTMLLIElement>('[data-room]').forEach(li => (li.onclick = () => {
      if (this.mode !== 'build') this.setMode('build');
      this.select({ kind: 'room', id: li.dataset.room! });
    }));
  }

  private refreshIssues() {
    const m = this.model;
    const opts = this.doc === 'base' ? {} : { base: this.store.effectiveBase(), diff: diffModels(this.store.effectiveBase(), m) };
    const issues = checkModel(m, opts).issues
      .map(i => ({ level: i.level, t: translateIssue(i.msg, m) }))
      .filter((i): i is { level: 'error' | 'warn' | 'info'; t: { text: string; ids: string[] } } => !!i.t);
    const el = $('issues');
    if (!issues.length) { el.innerHTML = '<h3>Comprobaciones</h3><p class="ok">✓ Todo encaja</p>'; return; }
    const icon = { error: '⛔', warn: '⚠️', info: 'ℹ️' };
    el.innerHTML = `<h3>Comprobaciones (${issues.length})</h3><ul class="issues">${issues.slice(0, 40)
      .map((i, n) => `<li class="${i.level}" data-n="${n}">${icon[i.level]} ${esc(i.t.text)}</li>`).join('')}</ul>`;
    el.querySelectorAll<HTMLLIElement>('[data-n]').forEach(li => (li.onclick = () => {
      const ids = issues[Number(li.dataset.n)].t.ids;
      const fid = ids.find(id => m.furniture.some(f => f.id === id));
      const oid = ids.find(id => m.openings.some(o => o.id === id));
      const wid = ids.find(id => m.walls.some(w => w.id === id));
      if (fid) { if (this.mode !== 'furnish') this.setMode('furnish'); this.select({ kind: 'furniture', id: fid }); }
      else if (oid || wid) { if (this.mode !== 'build') this.setMode('build'); this.select({ kind: oid ? 'opening' : 'wall', id: (oid ?? wid)! }); }
    }));
  }

  // ───────────── Small UI helpers ─────────────

  toast(msg: string, ms = 3500) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(Number(t.dataset.timer));
    t.dataset.timer = String(setTimeout(() => t.classList.remove('show'), ms));
  }

  form(title: string, fields: { name: string; label: string; value?: string; options?: string[][] }[], ok: string): Promise<Record<string, string> | null> {
    const dlg = $<HTMLDialogElement>('modal');
    dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${fields.map(f => `<label class="row">${esc(f.label)}${f.options
      ? `<select name="${f.name}">${f.options.map(([v, t]) => `<option value="${esc(v)}"${v === f.value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`
      : `<input name="${f.name}" value="${esc(f.value ?? '')}" required>`}</label>`).join('')}
      <div class="btns end"><button value="cancel" formnovalidate>Cancelar</button><button value="ok" class="primary">${esc(ok)}</button></div></form>`;
    dlg.showModal();
    (dlg.querySelector('input,select') as HTMLElement | null)?.focus();
    return new Promise(res => {
      dlg.onclose = () => {
        if (dlg.returnValue !== 'ok') return res(null);
        const fd = new FormData(dlg.querySelector('form')!);
        res(Object.fromEntries(fields.map(f => [f.name, String(fd.get(f.name) ?? '')])));
      };
    });
  }

  help() {
    const dlg = $<HTMLDialogElement>('modal');
    dlg.innerHTML = `<form method="dialog" class="help">
      <h2>Cómo funciona</h2>
      <p><b>Arriba</b> eliges qué ver: tu <b>plano actual</b>, <b>tus diseños</b> o las <b>ideas</b> ya preparadas. Todo se guarda solo en este navegador.</p>
      <h3>Tres modos</h3>
      <ul>
        <li><b>👁 Ver</b>: gira, acerca y date un paseo virtual.</li>
        <li><b>🧱 Construir</b>: mueve paredes arrastrándolas, dibuja paredes nuevas, pon puertas y ventanas. Las paredes se dividen en tramos donde se cruzan con otras, y cada tramo se mueve por separado. Las de fachada (exteriores) no se mueven. Las habitaciones y sus m² se calculan solas.</li>
        <li><b>🛋 Amueblar</b>: elige un mueble del catálogo, haz clic en el piso para colocarlo y arrástralo. Se pega solo a las paredes. Si se pone en <span style="color:#e04848">rojo</span> es que choca con algo.</li>
      </ul>
      <h3>Ratón y teclado</h3>
      <ul>
        <li>Clic izquierdo: seleccionar y arrastrar · Botón derecho: girar la cámara · Rueda: acercar</li>
        <li><kbd>R</kbd> girar mueble · <kbd>Supr</kbd> borrar · <kbd>Ctrl</kbd>+<kbd>Z</kbd> deshacer · <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicar · <kbd>Esc</kbd> cancelar</li>
      </ul>
      <h3>Guardar y compartir</h3>
      <p>Los cambios se guardan automáticamente <b>en este ordenador</b>. Para pasarlos a otra persona u otro ordenador usa <b>⬇ Exportar</b> y luego <b>⬆ Importar</b>.</p>
      <p class="muted small">Si editas una idea, se crea una copia tuya. Si editas el plano actual (para corregir medidas), los cambios se aplican a todos tus diseños.</p>
      <div class="btns end"><button class="primary" value="ok">Entendido</button></div></form>`;
    dlg.showModal();
  }
}

// ───────────── three.js helpers ─────────────

function disposeChildren(g: THREE.Object3D) {
  for (const c of [...g.children]) {
    g.remove(c);
    c.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
  }
}

function label(text: string, p: Vec2, y: number) {
  const el = document.createElement('div');
  el.className = 'dim-label';
  el.textContent = text;
  const o = new CSS2DObject(el);
  o.position.set(p[0], y, p[1]);
  return o;
}

function wallGhost(w: Wall, h: number, color: string) {
  const { dir } = wallFrame(w);
  const L = len(w.a, w.b);
  const m = new THREE.Mesh(new THREE.BoxGeometry(L, h, w.thickness), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false }));
  const c = at(w, L / 2);
  m.position.set(c[0], h / 2, c[1]);
  m.rotation.y = Math.atan2(-dir[1], dir[0]);
  return m;
}

/** Make a furniture group translucent (own material copies, shared ones stay untouched). */
function ghostify(g: THREE.Object3D) {
  g.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = (mesh.material as THREE.MeshStandardMaterial).clone();
    m.transparent = true;
    m.opacity = 0.7;
    m.depthWrite = false;
    m.userData.baseColor = m.color.getHex();
    mesh.material = m;
    mesh.castShadow = false;
  });
  return g;
}

function tintGhost(g: THREE.Object3D, bad: boolean) {
  g.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    m.color.setHex(bad ? 0xe04848 : m.userData.baseColor);
  });
}
