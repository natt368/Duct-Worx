export const whole = (n: number): string => Math.round(n).toLocaleString('en-CA');

/** Inches to the nearest 1/16, e.g. 32 1/2" */
export function inch(v: number): string {
  const n = Math.round(Math.abs(v) * 16), w = Math.floor(n / 16);
  let a = n % 16, b = 16;
  while (a && a % 2 === 0) { a /= 2; b /= 2; }
  return (v < 0 && n ? '-' : '') + (w || !a ? String(w) : '') + (a ? (w ? ' ' : '') + a + '/' + b : '') + '"';
}

/** Feet as 12' 6" for labels. */
export function feet(v: number): string {
  const total = Math.round(Math.abs(v) * 12 * 16) / 16, f = Math.floor(total / 12), i = total - f * 12;
  return (v < 0 ? '-' : '') + f + "'" + (i ? ' ' + inch(i) : '');
}

/** Reads typed lengths in feet: 12, 12.5, 12' 6, 12'6" or 6". */
export function parseFeet(s: string): number | null {
  const t = s.trim();
  let m = t.match(/^(\d+(?:\.\d+)?)\s*"$/);
  if (m) return +m[1] / 12;
  m = t.match(/^(\d*\.?\d+)\s*(?:'|ft)?$/i);
  if (m) return +m[1];
  m = t.match(/^(\d+)\s*(?:'|ft|-)\s*(\d+(?:\.\d+)?)\s*"?$/i);
  return m ? +m[1] + +m[2] / 12 : null;
}

export const safeName = (t: string): string =>
  t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'Project';

export const slug = (t: string): string =>
  t.replace(/×/g, 'x').replace(/"/g, 'in').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'fitting';
