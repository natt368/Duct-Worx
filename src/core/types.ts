/** Feet for the building, inches for duct, CFM for air, °C for temperature. */
export type Shape = 'round' | 'rect';
export type ItemType = 'unit' | 'out' | 'fan';

export interface Settings {
  length: number; width: number; wallHeight: number; shape: Shape; maxDuctHeight: number;
  friction: number; maxVelocity: number; ductElevation: number; gauge: number; seam: number; end: number;
  outsideTemp: number; supplyTemp: number;
  /** grid snap in inches, 0 = off */
  snap: number;
  /** allow for metal thickness and bends in the patterns */
  bendOn: boolean; kFactor: number; bendRadius: number;
  /** length of a 4 ft wide sheet, inches: 96 or 120 */
  sheet: number;
  /** a dust collection job; blank = makeup air */
  system?: 'dust';
  /** the usual connection for fittings in this job */
  join?: Join;
  /** branches off round duct: a straight 90° tap, or a 45° Y with a 45° elbow. blank = tap */
  branch?: 'tee' | 'wye';
  /** dust only: how many machines run at once, and the slowest air that still carries chips, ft/min */
  running?: number; minBranch?: number; minMain?: number;
  /** length of a stock straight joint, ft; blank = 10 */
  joint?: number;
}
export const ROOM_USES = ['shop', 'wash bay', 'office', 'storage', 'paint', 'other'] as const;
export interface Room {
  id: string; name: string; x: number; y: number; w: number; h: number;
  /** ft; blank = building wall height */
  ceiling?: number;
  use?: (typeof ROOM_USES)[number];
  /** target airflow: either CFM, or air changes per hour */
  cfm?: number;
  ach?: number;
}
export const OPENINGS = {
  door: { label: 'Door', width: 3, height: 6.67, sill: 0 },
  overhead: { label: 'Overhead door', width: 10, height: 10, sill: 0 },
  window: { label: 'Window', width: 4, height: 3, sill: 3.5 },
} as const;
export type OpeningKind = keyof typeof OPENINGS;
/** x,y is the middle of the opening, on its wall. No kind is a plain opening, as older files have. */
export interface Opening { id: string; name: string; x: number; y: number; width: number; vertical: boolean; kind?: OpeningKind; height?: number; sill?: number }
/** How tall an opening is and how far off the floor. */
export const openingRise = (o: Opening) => ({ height: o.height ?? (o.kind ? OPENINGS[o.kind].height : 8), sill: o.sill ?? (o.kind ? OPENINGS[o.kind].sill : 0) });
export interface Duct { second?: true; id: string; x1: number; y1: number; x2: number; y2: number; size?: string; shape?: Shape;
  /** height of the duct centre above the floor, ft; blank = project setting */
  z?: number }
export interface Item { id: string; type: ItemType; x: number; y: number; cfm: number; name: string; open?: string;
  /** a collector or unit's housing, ft: across, front to back, and tall. Blank = 5, 5 and 4 */
  w?: number; d?: number; h?: number;
  /** a collector's dust bin or drum, inches across and tall; blank = none */
  binD?: number; binH?: number;
  /** outlet, unit or fan height above the floor, ft; blank = at duct height */
  z?: number;
  /** which way a unit or fan blows on the plan; blank = worked out from the duct or the nearest wall */
  dir?: Heading;
  /** a fan's discharge opening; `open` is its inlet */
  out?: string }
export const HEADINGS = ['right', 'down', 'left', 'up', 'roof'] as const;
export type Heading = (typeof HEADINGS)[number];
export type Params = Record<string, number>;
export interface ExtraFitting { id: string; type: string; name: string; qty: number; par: Params; note?: string; join?: Join }

export interface Project {
  app: 'DUCT WORX';
  version: 3;
  id: string;
  name: string;
  customer: string;
  created: string;
  modified: string;
  settings: Settings;
  rooms: Room[];
  openings: Opening[];
  ducts: Duct[];
  items: Item[];
  fittingOverrides: Record<string, Params>;
  extraFittings: ExtraFitting[];
  /** fittings joined some other way than usual, by fitting name */
  joins?: Record<string, Join>;
  /** notes on fittings on the plan, by fitting name */
  notes?: Record<string, string>;
  background: Background | null;
}
/** A floor plan picture traced over. It sits with its top left corner at x, y (ft). */
export interface Background { data: string; w: number; h: number; x: number; y: number; ftPerPx: number; fade: number }

export const ITEM_NAME: Record<ItemType, string> = { unit: 'Makeup air unit', out: 'Air outlet', fan: 'Exhaust fan' };
const DUST_NAME: Record<ItemType, string> = { unit: 'Dust collector', out: 'Machine', fan: 'Exhaust fan' };
export const itemName = (s: Settings, t: ItemType): string => (s.system === 'dust' ? DUST_NAME : ITEM_NAME)[t];
/** How a fitting is joined to the duct. Written on drawings and lists; it does not change any cut size. */
export const JOIN_GROUPS = {
  'Round': ['Crimped end', 'Beaded crimp', 'Splice (coupling)', 'Drawband', 'Clamp (quick connect)', 'Rolled lip and clamp ring', 'Van Stone flange', 'Angle ring flange'],
  'Square and rectangular': ['Slip and drive', 'Standing S', 'Standing S and drive', 'TDC / TDF flange', 'Ductmate flange', 'Companion angle flange', 'Flange'],
  'Branch and take-off': ['Collar', 'Spin-in collar', 'Dovetail collar', 'Flanged collar', 'Saddle tap', 'Conical tap', 'Bellmouth', 'Countersunk'],
  'Other': ['Welded', 'Flexible connector', 'Sleeve and sealant'],
} as const;
export type Join = (typeof JOIN_GROUPS)[keyof typeof JOIN_GROUPS][number];
export const JOINS = Object.values(JOIN_GROUPS).flat() as unknown as [Join, ...Join[]];
/** Settings a new dust collection job starts with. */
export const DUST: Partial<Settings> = { system: 'dust', shape: 'round', branch: 'wye', running: 1, minBranch: 4000, minMain: 3500, maxVelocity: 6000 };
/** Usual woodshop machines. Starting numbers only: the maker's figures for the machine come first. */
export const MACHINES: { name: string; cfm: number; port: string }[] = [
  { name: 'Table saw', cfm: 400, port: '4' }, { name: 'Miter saw', cfm: 400, port: '4' }, { name: 'Band saw', cfm: 400, port: '4' },
  { name: 'Jointer', cfm: 450, port: '4' }, { name: 'Planer', cfm: 800, port: '6' }, { name: 'Drum sander', cfm: 550, port: '5' },
  { name: 'Router table', cfm: 400, port: '4' }, { name: 'Shaper', cfm: 550, port: '5' }, { name: 'Floor sweep', cfm: 400, port: '4' },
];
export const WEIGHT_PER_FT2: Record<number, number> = { 26: 0.906, 24: 1.156, 22: 1.406, 20: 1.656, 18: 2.156 };
export const newId = (): string => crypto.randomUUID();

/** The housing of a collector or unit, ft. */
export const housing = (i: Pick<Item, 'w' | 'd' | 'h'>) => ({ w: i.w ?? 5, d: i.d ?? 5, h: i.h ?? 4 });
/** From the middle of a collector or unit to the side a duct leaves by, going in direction u. Any side will do. */
export function toFace(i: Pick<Item, 'w' | 'd' | 'h'>, u: { x: number; y: number }): number {
  const { w, d } = housing(i), ax = Math.abs(u.x), ay = Math.abs(u.y);
  return Math.min(ax > 1e-9 ? w / 2 / ax : Infinity, ay > 1e-9 ? d / 2 / ay : Infinity, Math.max(w, d));
}

/** Usual dust bins, outside sizes in inches, rings included: across and tall. */
export const BINS: { name: string; d: number; h: number }[] = [
  { name: '20 gal can', d: 20, h: 24 },
  { name: '30 gal drum', d: 19.5, h: 29.5 },
  { name: '55 gal drum', d: 23.5, h: 35 },
];
/** Room left over the bin for its lid and the hose or chute, inches. */
export const BIN_CLEAR = 3;
export const binName = (i: Pick<Item, 'binD' | 'binH'>) => BINS.find((b) => b.d === i.binD && b.h === i.binH)?.name ?? 'Dust bin';
/**
 * Where a collector's bin stands, ft: on the floor under the collector if it fits below the box, otherwise on the floor
 * in front of it (toward the bottom of the plan). z is the collector's inlet height.
 */
export function dustBin(i: Item, z: number): { x: number; y: number; d: number; h: number; under: boolean } | null {
  if (!i.binD || !i.binH) return null;
  const box = housing(i), d = i.binD / 12, h = i.binH / 12, under = Math.max(0, z - box.h / 2) >= h + BIN_CLEAR / 12 - 0.001;
  return { x: i.x, y: under ? i.y : i.y + box.d / 2 + d / 2 + 0.25, d, h, under };
}
