import codeBase from '../../model/base';
import { applyOps, buildModel, diffToOps } from '../core/reform';
import { detectRooms } from '../core/rooms';
import { normalizeWalls } from '../core/walls';
import type { FlatModel, Op } from '../core/types';
import { registry } from '../viewer/registry';

// Designs live in this browser (localStorage). Each design = parent (base or a template) + ops,
// so fixes to the base plan carry over to every design built on it.

export interface Design { id: string; title: string; parent: string; ops: Op[]; updated: number }
interface Data { version: 1; designs: Design[]; baseFix: Op[]; current: string }

const KEY = 'javipiso:v1';
export type DocKey = 'base' | `tpl:${string}` | `des:${string}`;

export class Store {
  data: Data = { version: 1, designs: [], baseFix: [], current: 'base' };
  /** False when the browser blocks storage (private mode): edits still work but aren't kept. */
  persistent = true;
  /** First visit in this browser. */
  fresh = true;

  constructor() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { this.data = { ...this.data, ...JSON.parse(raw) }; this.fresh = false; }
    } catch { this.persistent = false; }
    if (!this.exists(this.data.current as DocKey)) this.data.current = 'base';
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { this.persistent = false; }
  }

  get current() { return this.data.current as DocKey; }
  set current(k: DocKey) { this.data.current = k; this.save(); }

  exists(k: DocKey) {
    if (k === 'base') return true;
    if (k.startsWith('tpl:')) return !!registry[k.slice(4)];
    return this.data.designs.some(d => d.id === k.slice(4));
  }
  design(k: DocKey) { return this.data.designs.find(d => `des:${d.id}` === k); }
  templates() { return Object.entries(registry).map(([id, r]) => ({ id, title: r.title })).sort((a, b) => a.title.localeCompare(b.title)); }

  title(k: DocKey) {
    if (k === 'base') return 'Plano actual';
    if (k.startsWith('tpl:')) return registry[k.slice(4)]?.title ?? k;
    return this.design(k)?.title ?? k;
  }

  /** Base plan with this browser's corrections applied. */
  effectiveBase(): FlatModel {
    return normalizeWalls(applyOps(codeBase, this.data.baseFix, 'correcciones', true));
  }
  get codeBase() { return codeBase; }
  private baseWallsChanged() { return this.data.baseFix.some(o => o.kind === 'wall'); }

  parentModel(parent: string): FlatModel {
    const eb = this.effectiveBase();
    if (parent === 'base') return eb;
    const m = buildModel(eb, registry, parent, true);
    // Code templates have hand-drawn rooms; if the base walls were corrected, re-detect them.
    if (this.baseWallsChanged()) m.rooms = detectRooms(m);
    return m;
  }

  model(k: DocKey): FlatModel {
    if (k === 'base') return this.effectiveBase();
    if (k.startsWith('tpl:')) return this.parentModel(k.slice(4));
    const d = this.design(k)!;
    const m = normalizeWalls(applyOps(this.parentModel(d.parent), d.ops, d.title, true));
    m.name = d.title;
    return m;
  }

  /** Parent model of a document (for highlighting changes and structural checks). */
  reference(k: DocKey): FlatModel {
    if (k === 'base') return codeBase;
    if (k.startsWith('tpl:')) return this.effectiveBase();
    return this.parentModel(this.design(k)!.parent);
  }

  /** Save an edited model into the document. Templates are read-only → returns a new design key. */
  commit(k: DocKey, model: FlatModel): DocKey {
    if (k === 'base') {
      this.data.baseFix = diffToOps(codeBase, model);
      this.save();
      return k;
    }
    if (k.startsWith('tpl:')) {
      const tpl = k.slice(4);
      const d = this.create(`${registry[tpl].title} (mi versión)`, tpl);
      k = `des:${d.id}`;
      this.data.current = k;
    }
    const d = this.design(k)!;
    d.ops = diffToOps(this.parentModel(d.parent), model);
    d.updated = Date.now();
    this.save();
    return k;
  }

  create(title: string, parent: string, ops: Op[] = []): Design {
    const d: Design = { id: Math.random().toString(36).slice(2, 9), title, parent, ops, updated: Date.now() };
    this.data.designs.push(d);
    this.save();
    return d;
  }

  remove(k: DocKey) {
    if (k === 'base') this.data.baseFix = [];
    else this.data.designs = this.data.designs.filter(d => `des:${d.id}` !== k);
    if (!this.exists(this.current)) this.data.current = 'base';
    this.save();
  }

  rename(k: DocKey, title: string) {
    const d = this.design(k);
    if (d) { d.title = title; this.save(); }
  }

  /** JSON file contents for Exportar. Same shape as a code reform → drop into model/reforms/. */
  exportJson(k: DocKey): { filename: string; json: string } {
    if (k === 'base') {
      return { filename: 'correcciones-plano.json', json: JSON.stringify({ kind: 'base-fix', title: 'Correcciones del plano actual', ops: this.data.baseFix }, null, 2) };
    }
    let d = this.design(k);
    if (!d && k.startsWith('tpl:')) d = { id: k.slice(4), title: this.title(k), parent: k.slice(4), ops: [], updated: Date.now() };
    const slug = d!.title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'diseno';
    const body = { title: d!.title, description: 'Diseño exportado desde el editor web', ...(d!.parent !== 'base' ? { extends: d!.parent } : {}), ops: d!.ops };
    return { filename: `${slug}.json`, json: JSON.stringify(body, null, 2) };
  }

  /** Import a file produced by exportJson. Returns the new document key. */
  importJson(text: string): DocKey {
    const j = JSON.parse(text);
    if (!Array.isArray(j.ops)) throw new Error('El archivo no es un diseño válido.');
    if (j.kind === 'base-fix') {
      this.data.baseFix = j.ops;
      this.save();
      return 'base';
    }
    const parent = j.extends && registry[j.extends] ? j.extends : 'base';
    const d = this.create(String(j.title ?? 'Diseño importado'), parent, j.ops.flat());
    this.model(`des:${d.id}`); // throws early if broken
    return `des:${d.id}`;
  }
}
