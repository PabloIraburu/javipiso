import type { FlatModel, FurnitureType, OpeningKind, RoomType } from '../core/types';

export const ROOM_TYPES: Record<RoomType, string> = {
  bedroom: 'Dormitorio', living: 'Salón', kitchen: 'Cocina', bathroom: 'Baño', hall: 'Pasillo / recibidor',
  balcony: 'Balcón / terraza', storage: 'Trastero / vestidor', office: 'Despacho', other: 'Otro',
};

export const CATEGORIES = ['Dormitorio', 'Salón', 'Comedor', 'Cocina', 'Baño', 'Otros'] as const;
export type Category = (typeof CATEGORIES)[number];

export const FURNITURE: Record<FurnitureType, { name: string; icon: string; cat: Category }> = {
  bedDouble: { name: 'Cama doble', icon: '🛏️', cat: 'Dormitorio' },
  bedSingle: { name: 'Cama individual', icon: '🛏️', cat: 'Dormitorio' },
  nightstand: { name: 'Mesilla', icon: '🗄️', cat: 'Dormitorio' },
  wardrobe: { name: 'Armario', icon: '🚪', cat: 'Dormitorio' },
  dresser: { name: 'Cómoda', icon: '🗄️', cat: 'Dormitorio' },
  desk: { name: 'Escritorio', icon: '🖥️', cat: 'Dormitorio' },
  officeChair: { name: 'Silla de escritorio', icon: '🪑', cat: 'Dormitorio' },
  sofa: { name: 'Sofá', icon: '🛋️', cat: 'Salón' },
  sofaChaise: { name: 'Sofá chaise longue', icon: '🛋️', cat: 'Salón' },
  armchair: { name: 'Butaca', icon: '💺', cat: 'Salón' },
  coffeeTable: { name: 'Mesa de centro', icon: '☕', cat: 'Salón' },
  tvUnit: { name: 'Mueble TV', icon: '📺', cat: 'Salón' },
  bookshelf: { name: 'Librería', icon: '📚', cat: 'Salón' },
  rug: { name: 'Alfombra', icon: '🟫', cat: 'Salón' },
  plant: { name: 'Planta', icon: '🪴', cat: 'Salón' },
  diningTable: { name: 'Mesa de comedor', icon: '🍽️', cat: 'Comedor' },
  roundTable: { name: 'Mesa redonda', icon: '⚪', cat: 'Comedor' },
  chair: { name: 'Silla', icon: '🪑', cat: 'Comedor' },
  stool: { name: 'Taburete', icon: '🪑', cat: 'Comedor' },
  counter: { name: 'Mueble bajo + encimera', icon: '🧱', cat: 'Cocina' },
  counterSink: { name: 'Fregadero', icon: '🚰', cat: 'Cocina' },
  counterCooktop: { name: 'Placa + horno', icon: '🔥', cat: 'Cocina' },
  upperCabinet: { name: 'Mueble alto', icon: '🗃️', cat: 'Cocina' },
  fridge: { name: 'Nevera', icon: '🧊', cat: 'Cocina' },
  tallUnit: { name: 'Columna / despensa', icon: '🗄️', cat: 'Cocina' },
  dishwasher: { name: 'Lavavajillas', icon: '🍽️', cat: 'Cocina' },
  washingMachine: { name: 'Lavadora / secadora', icon: '🫧', cat: 'Cocina' },
  island: { name: 'Isla de cocina', icon: '🏝️', cat: 'Cocina' },
  toilet: { name: 'Inodoro', icon: '🚽', cat: 'Baño' },
  bathtub: { name: 'Bañera', icon: '🛁', cat: 'Baño' },
  showerTray: { name: 'Plato de ducha', icon: '🚿', cat: 'Baño' },
  bathroomSink: { name: 'Lavabo', icon: '🪥', cat: 'Baño' },
  box: { name: 'Caja genérica', icon: '📦', cat: 'Otros' },
};

export const OPENINGS: Record<OpeningKind, { name: string; icon: string; width: number }> = {
  door: { name: 'Puerta', icon: '🚪', width: 0.8 },
  doubleDoor: { name: 'Puerta doble', icon: '🚪', width: 1.4 },
  slidingDoor: { name: 'Puerta corredera', icon: '↔️', width: 0.9 },
  window: { name: 'Ventana', icon: '🪟', width: 1.2 },
  opening: { name: 'Hueco (sin puerta)', icon: '⬜', width: 0.9 },
};

export const STRUCTURAL = { no: 'No', unknown: 'No se sabe', likely: 'Probablemente sí', yes: 'Sí' } as const;

/** Friendly name for any element id in the model. */
export function nameOf(model: FlatModel, id: string): string {
  const f = model.furniture.find(x => x.id === id);
  if (f) return f.label ?? FURNITURE[f.type]?.name ?? id;
  const o = model.openings.find(x => x.id === id);
  if (o) return OPENINGS[o.kind].name.toLowerCase();
  const r = model.rooms.find(x => x.id === id);
  if (r) return r.name;
  if (model.walls.some(x => x.id === id)) return 'una pared';
  return id;
}

/** Translate check messages to Spanish, replacing ids with friendly names. Returns null to hide. */
export function translateIssue(msg: string, model: FlatModel): { text: string; ids: string[] } | null {
  const ids: string[] = [];
  const n = (id: string) => { ids.push(id); return `«${nameOf(model, id)}»`; };
  const rules: [RegExp, (...m: string[]) => string | null][] = [
    [/^(\S+) intersects wall (\S+)$/, (a, w) => `${n(a)} atraviesa ${nameOf(model, w)}`],
    [/^(\S+) overlaps (\S+)$/, (a, b) => `${n(a)} se solapa con ${n(b)}`],
    [/^(\S+) blocks swing of (\S+)$/, (a, o) => `${n(a)} impide abrir la ${n(o)}`],
    [/^(\S+) blocks passage of (\S+)$/, (a, o) => `${n(a)} bloquea el paso por la ${n(o)}`],
    [/^(\S+): less than ([\d.]+)m free in front \(wall (\S+)\).*$/, (a, d) => `${n(a)}: menos de ${d} m libres delante (¿está girado al revés?)`],
    [/^(\S+): less than ([\d.]+)m free in front \((\S+)\)$/, (a, d, b) => `${n(a)}: menos de ${d} m libres delante (${n(b)})`],
    [/^(\S+) center .* is outside every room$/, a => `${n(a)} está fuera de la vivienda`],
    [/^reform (removes|modifies) EXTERIOR wall (\S+).*$/, (v, w) => `Se ${v === 'removes' ? 'elimina' : 'modifica'} una pared de fachada (${w}): requiere licencia`],
    [/^reform (removes|modifies) wall (\S+) marked structural.*$/, (v, w) => (ids.push(w), `Se ${v === 'removes' ? 'elimina' : 'modifica'} un posible muro de carga: consultar con un técnico`)],
    [/^reform (removes|modifies) wall (\S+) \(structural unknown\)$/, (v, w) => (ids.push(w), `Se ${v === 'removes' ? 'elimina' : 'modifica'} una pared que podría ser de carga`)],
    [/^opening (\S+) .* exceeds wall .*$/, o => `La ${n(o)} no cabe en su pared`],
    [/^openings (\S+) and (\S+) overlap.*$/, (a, b) => `${n(a)} y ${n(b)} se solapan`],
    [/^rooms (\S+) and (\S+) overlap$/, () => null],
    [/^door (\S+) has no opensInto room$/, () => null],
  ];
  for (const [re, f] of rules) {
    const m = msg.match(re);
    if (m) {
      const text = f(...m.slice(1));
      return text === null ? null : { text, ids };
    }
  }
  return { text: msg, ids };
}
