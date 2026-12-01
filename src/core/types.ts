// Shared model types. Units: meters. Plan coords: x → east (right), y → south (down).

export type Vec2 = [number, number];

export type Structural = 'yes' | 'likely' | 'no' | 'unknown';

export interface Wall {
  id: string;
  /** Centerline start/end. */
  a: Vec2;
  b: Vec2;
  thickness: number;
  /** Defaults to model.ceilingHeight. Use lower values for half-walls / bar counters. */
  height?: number;
  structural?: Structural;
  exterior?: boolean;
  note?: string;
}

export type OpeningKind = 'door' | 'doubleDoor' | 'slidingDoor' | 'window' | 'opening';

export interface Opening {
  id: string;
  wall: string;
  kind: OpeningKind;
  /** Distance from wall.a to the opening CENTER, along the wall. */
  offset: number;
  width: number;
  /** Top of the opening. Defaults: doors/openings 2.1, windows 2.2. */
  head?: number;
  /** Bottom of windows. Default 0.9. */
  sill?: number;
  /** Door hinge end: towards wall.a ('start') or wall.b ('end'). Default 'start'. */
  hinge?: 'start' | 'end';
  /** Room id the door swings into (used when `swing` is not set). */
  opensInto?: string;
  /** Side the door swings to: +1 = left of a→b (wallFrame normal), -1 = right. Overrides opensInto. */
  swing?: 1 | -1;
  note?: string;
}

export type RoomType = 'bedroom' | 'living' | 'kitchen' | 'bathroom' | 'hall' | 'balcony' | 'storage' | 'office' | 'other';

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  /** Interior floor polygon (inner wall faces), clockwise or counter-clockwise. */
  polygon: Vec2[];
}

export type FurnitureType =
  | 'bedDouble' | 'bedSingle' | 'nightstand' | 'wardrobe' | 'dresser' | 'desk' | 'officeChair'
  | 'sofa' | 'sofaChaise' | 'armchair' | 'coffeeTable' | 'tvUnit' | 'bookshelf' | 'rug' | 'plant'
  | 'diningTable' | 'roundTable' | 'chair' | 'stool'
  | 'counter' | 'counterSink' | 'counterCooktop' | 'upperCabinet' | 'fridge' | 'tallUnit' | 'dishwasher' | 'washingMachine' | 'island'
  | 'toilet' | 'bathtub' | 'showerTray' | 'bathroomSink'
  | 'box';

export interface Furniture {
  id: string;
  type: FurnitureType;
  /** Footprint center in plan coords. */
  pos: Vec2;
  /** Clockwise degrees in plan view. 0 = front faces south (+y), 90 = west, 180 = north, 270 = east. */
  rot?: number;
  /** [width (along front), depth, height]. Defaults from catalog. */
  size?: [number, number, number];
  /** Height of the bottom above floor (e.g. upper cabinets). Defaults from catalog. */
  elevation?: number;
  color?: string;
  label?: string;
  /** Fixed fixture/built-in from the current state. */
  builtIn?: boolean;
}

export interface FlatModel {
  name: string;
  ceilingHeight: number;
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  furniture: Furniture[];
}

export type Kind = 'wall' | 'opening' | 'room' | 'furniture';
export interface KindMap { wall: Wall; opening: Opening; room: Room; furniture: Furniture }
export const COLLECTION = { wall: 'walls', opening: 'openings', room: 'rooms', furniture: 'furniture' } as const;

export type Op =
  | { op: 'add'; kind: Kind; item: Wall | Opening | Room | Furniture }
  | { op: 'remove'; kind: Kind; id: string }
  | { op: 'update'; kind: Kind; id: string; patch: Partial<Wall | Opening | Room | Furniture> };

export interface Reform {
  title: string;
  description?: string;
  /** Id (file name) of another reform to build on top of. Omit to start from base. */
  extends?: string;
  ops: (Op | Op[])[];
}
