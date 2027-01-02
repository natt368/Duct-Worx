import type { Settings, Shape } from './types';

export interface Size { r?: 1; h?: number; w: number; t: string; de: number; area: number }

export const STOCK = [4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 40, 42, 48, 54, 60, 66, 72, 84, 96];

/** Velocity pressure losses used for turns. These are estimates, kept in one place. */
/** Loss coefficients in velocity pressures. A fire damper out of the air stream is small; a wall louver or cap with its screen about half. */
export const LOSS = { elbow: 0.3, branch: 0.6, damper: 0.2, louver: 0.5 } as const;

/** Round equal of an a × b rectangular duct, inches. */
export const roundEqual = (a: number, b: number): number => (1.3 * (a * b) ** 0.625) / (a + b) ** 0.25;
/** Friction loss, in. w.g. per 100 ft, galvanized steel at sea level. */
export const friction = (cfm: number, d: number): number => (0.109136 * cfm ** 1.9) / d ** 5.02;
export const velocityPressure = (fpm: number): number => (fpm / 4005) ** 2;
export const heatBtuh = (cfm: number, fromC: number, toC: number): number => 1.08 * cfm * (toC - fromC) * 1.8;

export const round = (d: number): Size => ({ r: 1, t: d + '"', de: d, area: (Math.PI * d * d) / 576, w: d });
export const rect = (w: number, h: number): Size => ({ h, t: w + '×' + h + '"', de: roundEqual(w, h), area: (w * h) / 144, w });

/** "14" or "20x12" */
export function parseSize(s: unknown): Size | null {
  const m = String(s).match(/^\s*(\d+(?:\.\d+)?)\s*"?\s*(?:[x×]\s*(\d+(?:\.\d+)?))?\s*"?\s*$/i);
  if (!m || +m[1] < 2 || +m[1] > 200 || (m[2] && (+m[2] < 2 || +m[2] > 200))) return null;
  return m[2] ? rect(+m[1], +m[2]) : round(+m[1]);
}

/** Dust duct: the largest stock round that still moves the air fast enough to carry chips. */
export function dustSize(cfm: number, minFpm: number): Size {
  const most = Math.sqrt((cfm * 576) / (Math.PI * minFpm));
  return round([...STOCK].reverse().find((d) => d <= most + 0.05) ?? STOCK[0]);
}

export function sizeFor(cfm: number, s: Pick<Settings, 'shape' | 'friction' | 'maxVelocity' | 'maxDuctHeight'> & { shape: Shape }): Size {
  if (!cfm) return s.shape === 'rect' ? rect(6, 6) : round(4);
  const need = ((0.109136 * cfm ** 1.9) / s.friction) ** (1 / 5.02), ar = cfm / s.maxVelocity;
  if (s.shape === 'round') {
    const d = Math.max(need, Math.sqrt((ar * 576) / Math.PI));
    return round(STOCK.find((x) => x >= d - 0.05) || Math.ceil(d));
  }
  const h = Math.min(s.maxDuctHeight, Math.max(6, Math.ceil(need / 2) * 2));
  let w = Math.max(6, Math.ceil(h / 2) * 2);
  while ((roundEqual(w, h) < need || (w * h) / 144 < ar) && w < 400) w += 2;
  return rect(w, h);
}
