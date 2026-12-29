/** Feet for the building, inches for duct, CFM for air, °C for temperature. */
export type Shape = 'round' | 'rect';
export type ItemType = 'unit' | 'out' | 'fan';

export interface Settings {
  length: number; width: number; wallHeight: number; shape: Shape; maxDuctHeight: number;
  friction: number; maxVelocity: number; ductElevation: number; gauge: number; seam: number; end: number;
  outsideTemp: number; supplyTemp: number;
  /** grid snap in inches, 0 = off */
  snap: number;
}
export interface Room { id: string; name: string; x: number; y: number; w: number; h: number }
export interface Opening { id: string; name: string; x: number; y: number; width: number; vertical: boolean }
export interface Duct { id: string; x1: number; y1: number; x2: number; y2: number; size?: string; shape?: Shape }
export interface Item { id: string; type: ItemType; x: number; y: number; cfm: number; name: string; open?: string }
export type Params = Record<string, number>;
export interface ExtraFitting { id: string; type: string; name: string; qty: number; par: Params }

export interface Project {
  app: 'DUCT WORX';
  version: 1;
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
  background: null;
}

export const ITEM_NAME: Record<ItemType, string> = { unit: 'Makeup air unit', out: 'Air outlet', fan: 'Exhaust fan' };
export const WEIGHT_PER_FT2: Record<number, number> = { 26: 0.906, 24: 1.156, 22: 1.406, 20: 1.656, 18: 2.156 };
export const newId = (): string => crypto.randomUUID();
