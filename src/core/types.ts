/** Feet for the building, inches for duct, CFM for air, °C for temperature. */
export type Shape = 'round' | 'rect';
export type ItemType = 'unit' | 'out' | 'fan' | 'damper';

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
  /** how lengths are shown and typed: blank = all in inches, 'ft' = feet and inches */
  units?: 'ft';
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
  louver: { label: 'Wall louver (duct through the wall)', width: 2, height: 2, sill: 11 },
  floor: { label: 'Hole in the floor', width: 2, height: 2, sill: 0 },
} as const;
export type OpeningKind = keyof typeof OPENINGS;
/**
 * x,y is the middle of the opening, on its wall. No kind is a plain opening, as older files have.
 * A hole in the floor sits anywhere: width is left to right on the plan and height is top to bottom, both ft.
 * A wall louver lets air in or out where a duct meets the wall: `flow` says which; blank = worked out from the run.
 */
export interface Opening { id: string; name: string; x: number; y: number; width: number; vertical: boolean; kind?: OpeningKind; height?: number; sill?: number; flow?: 'in' | 'out' }
/** How tall an opening is and how far off the floor. */
export const openingRise = (o: Opening) => ({ height: o.height ?? (o.kind ? OPENINGS[o.kind].height : 8), sill: o.sill ?? (o.kind ? OPENINGS[o.kind].sill : 0) });
export interface Duct { second?: true; id: string; x1: number; y1: number; x2: number; y2: number; size?: string; shape?: Shape;
  /** height of the duct centre above the floor, ft; blank = project setting */
  z?: number;
  /** height at the second end, ft, for a duct that slopes up or down; blank = level */
  z2?: number;
  /** flexible hose instead of sheet metal */
  flex?: true }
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
  out?: string;
  /** a collector or unit with its duct on top of the box instead of the side */
  top?: true;
  /** where a collector's bin was put by hand, ft; blank = beside or under the collector */
  binX?: number; binY?: number;
  /** which way air leaves an outlet at the end of a run; blank = straight out the end */
  face?: Face }
export const FACES = ['end', 'left', 'right', 'up', 'down'] as const;
export type Face = (typeof FACES)[number];
export const FACE_NAME: Record<Face, string> = { end: 'Straight out the end', left: 'Out the left side', right: 'Out the right side', up: 'Out the top', down: 'Out the bottom' };
export const HEADINGS = ['right', 'down', 'left', 'up', 'roof'] as const;
export type Heading = (typeof HEADINGS)[number];
export type Params = Record<string, number>;
export interface ExtraFitting { id: string; type: string; name: string; qty: number; par: Params; note?: string; join?: Join;
  /** where it is shown on the plan, ft, and which way it points, degrees; blank = not on the plan */
  at?: { x: number; y: number; z?: number; turn?: number } }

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

export const ITEM_NAME: Record<ItemType, string> = { unit: 'Makeup air unit', out: 'Air outlet', fan: 'Exhaust fan', damper: 'Fire damper' };
const DUST_NAME: Record<ItemType, string> = { unit: 'Dust collector', out: 'Machine', fan: 'Exhaust fan', damper: 'Fire damper' };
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
export const housing = (i: Pick<Item, 'w' | 'd' | 'h'> & { type?: ItemType }) => (i.type === 'fan' ? { w: i.w ?? 2, d: i.d ?? 2, h: i.h ?? 2 } : { w: i.w ?? 5, d: i.d ?? 5, h: i.h ?? 4 });
/** A fire damper's sleeve along the duct, ft: 16" is usual. */
export const DAMPER_LEN = 16 / 12;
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
 * Where a collector's bin stands, ft: on the floor under the collector if it fits below the box with room for the lid,
 * otherwise on the floor beside it: in front (toward the bottom of the plan), behind, right or left, the first side
 * that is inside the building and that no duct leaves by. `clear` is false when no side is. z is the inlet height.
 * A makeup air job has no bin.
 */
export function dustBin(i: Item, z: number, p?: Project): { x: number; y: number; d: number; h: number; under: boolean; clear: boolean; apart?: boolean } | null {
  if (!i.binD || !i.binH || (p && p.settings.system !== 'dust')) return null;
  const box = housing(i), d = i.binD / 12, h = i.binH / 12;
  /* put by hand, apart from the collector: it stands where it was put */
  if (i.binX !== undefined && i.binY !== undefined) {
    const inside = !p || (i.binX - d / 2 >= 0 && i.binX + d / 2 <= p.settings.length && i.binY - d / 2 >= 0 && i.binY + d / 2 <= p.settings.width);
    const onBox = Math.abs(i.binX - i.x) < box.w / 2 + d / 2 && Math.abs(i.binY - i.y) < box.d / 2 + d / 2;
    return { x: i.binX, y: i.binY, d, h, under: false, clear: inside || !onBox, apart: true };
  }
  if (Math.max(0, z - box.h / 2) >= h + BIN_CLEAR / 12 - 0.001) return { x: i.x, y: i.y, d, h, under: true, clear: true };
  const out = (p?.ducts ?? []).flatMap((q) => {
    const at1 = q.x1 === i.x && q.y1 === i.y, at2 = q.x2 === i.x && q.y2 === i.y;
    if (!at1 && !at2) return [];
    const dx = at1 ? q.x2 - q.x1 : q.x1 - q.x2, dy = at1 ? q.y2 - q.y1 : q.y1 - q.y2, L = Math.hypot(dx, dy) || 1;
    return [{ x: dx / L, y: dy / L }];
  });
  const sides = [{ x: 0, y: 1 }, { x: 0, y: -1 }, { x: 1, y: 0 }, { x: -1, y: 0 }].map((u) => {
    const reach = (u.x ? box.w : box.d) / 2 + d / 2 + 0.25;
    return { x: i.x + u.x * reach, y: i.y + u.y * reach, u };
  });
  const ok = (q: { x: number; y: number; u: XY0 }) =>
    (!p || (q.x - d / 2 >= 0 && q.x + d / 2 <= p.settings.length && q.y - d / 2 >= 0 && q.y + d / 2 <= p.settings.width))
    && !out.some((v) => v.x * q.u.x + v.y * q.u.y > 0.5);
  const at = sides.find(ok);
  return { x: (at ?? sides[0]).x, y: (at ?? sides[0]).y, d, h, under: false, clear: !!at };
}
type XY0 = { x: number; y: number };
