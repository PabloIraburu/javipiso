import type { Furniture, FurnitureType } from './types';

export interface CatalogEntry {
  /** [width (along front), depth, height] in meters. */
  size: [number, number, number];
  color: string;
  label: string;
  elevation?: number;
  /** Ignored by collision checks (rugs, etc). */
  floorLayer?: boolean;
  /** Types this item may overlap without warning (chairs tucked under tables). */
  overlapOk?: FurnitureType[];
}

const TABLES: FurnitureType[] = ['diningTable', 'roundTable', 'desk', 'island', 'counter'];

export const CATALOG: Record<FurnitureType, CatalogEntry> = {
  bedDouble: { size: [1.5, 2.0, 0.55], color: '#c9b8a6', label: 'Cama 150' },
  bedSingle: { size: [0.9, 1.9, 0.55], color: '#c9b8a6', label: 'Cama 90' },
  nightstand: { size: [0.45, 0.4, 0.5], color: '#a68a6d', label: 'Mesilla' },
  wardrobe: { size: [1.8, 0.6, 2.3], color: '#d8cfc4', label: 'Armario' },
  dresser: { size: [1.0, 0.5, 0.8], color: '#a68a6d', label: 'Cómoda' },
  desk: { size: [1.2, 0.6, 0.75], color: '#b59572', label: 'Escritorio' },
  officeChair: { size: [0.6, 0.6, 1.0], color: '#555b66', label: 'Silla', overlapOk: TABLES },
  sofa: { size: [2.2, 0.9, 0.85], color: '#7d8fa3', label: 'Sofá' },
  sofaChaise: { size: [2.6, 1.6, 0.85], color: '#7d8fa3', label: 'Sofá chaise' },
  armchair: { size: [0.85, 0.85, 0.85], color: '#8fa37d', label: 'Butaca' },
  coffeeTable: { size: [1.1, 0.6, 0.42], color: '#a68a6d', label: 'Mesa centro' },
  tvUnit: { size: [1.8, 0.4, 0.5], color: '#8a7560', label: 'Mueble TV' },
  bookshelf: { size: [0.9, 0.35, 2.0], color: '#b59572', label: 'Librería' },
  rug: { size: [2.0, 1.4, 0.01], color: '#d9c7a7', label: 'Alfombra', floorLayer: true },
  plant: { size: [0.45, 0.45, 1.2], color: '#5f8f5a', label: 'Planta' },
  diningTable: { size: [1.6, 0.9, 0.75], color: '#b59572', label: 'Mesa' },
  roundTable: { size: [1.0, 1.0, 0.75], color: '#b59572', label: 'Mesa red.' },
  chair: { size: [0.45, 0.5, 0.9], color: '#8a7560', label: 'Silla', overlapOk: TABLES },
  stool: { size: [0.4, 0.4, 0.75], color: '#8a7560', label: 'Taburete', overlapOk: TABLES },
  counter: { size: [0.6, 0.6, 0.9], color: '#e8e4dc', label: 'Encimera' },
  counterSink: { size: [0.8, 0.6, 0.9], color: '#e8e4dc', label: 'Fregadero' },
  counterCooktop: { size: [0.6, 0.6, 0.9], color: '#e8e4dc', label: 'Placa' },
  upperCabinet: { size: [0.6, 0.35, 0.7], color: '#f0ede6', label: 'Alto', elevation: 1.45 },
  fridge: { size: [0.6, 0.65, 1.85], color: '#c8ccd0', label: 'Nevera' },
  tallUnit: { size: [0.6, 0.6, 2.1], color: '#e8e4dc', label: 'Columna' },
  dishwasher: { size: [0.6, 0.6, 0.85], color: '#c8ccd0', label: 'Lavavaj.' },
  washingMachine: { size: [0.6, 0.6, 0.85], color: '#f4f4f4', label: 'Lavadora' },
  island: { size: [1.8, 0.9, 0.9], color: '#e8e4dc', label: 'Isla' },
  toilet: { size: [0.38, 0.65, 0.8], color: '#f7f7f7', label: 'WC' },
  bathtub: { size: [1.6, 0.7, 0.55], color: '#f7f7f7', label: 'Bañera' },
  showerTray: { size: [0.9, 0.8, 0.05], color: '#eef2f5', label: 'Ducha' },
  bathroomSink: { size: [0.6, 0.45, 0.85], color: '#f7f7f7', label: 'Lavabo' },
  box: { size: [1, 1, 1], color: '#bbbbbb', label: 'Caja' },
};

export interface ResolvedFurniture extends Furniture {
  size: [number, number, number];
  rot: number;
  elevation: number;
  color: string;
  label: string;
}

export function resolveFurniture(f: Furniture): ResolvedFurniture {
  const c = CATALOG[f.type];
  if (!c) throw new Error(`Unknown furniture type '${f.type}' (${f.id}). Valid: ${Object.keys(CATALOG).join(', ')}`);
  return {
    ...f,
    size: f.size ?? c.size,
    rot: f.rot ?? 0,
    elevation: f.elevation ?? c.elevation ?? 0,
    color: f.color ?? c.color,
    label: f.label ?? c.label,
  };
}
