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
  /* inches can carry a fraction, as the labels show them: 14' 1 11/16" or 6 1/2" */
  const ins = (w?: string, a?: string, b?: string) => (w ? +w : 0) + (a ? +a / +b! : 0);
  m = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)\s*"$/);
  if (m && +m[3]) return ins(m[1], m[2], m[3]) / 12;
  /* whole inches only when a space, a quote or the end follows, so 42' 11/16" is not read as 42' 1 1/16" */
  m = t.match(/^(\d+)\s*(?:'|ft|-)\s*(?:(\d+(?:\.\d+)?)(?=\s|"|$))?\s*(?:(\d+)\/(\d+))?\s*"?$/i);
  if (m && (m[2] || m[3]) && (!m[3] || +m[4])) return +m[1] + ins(m[2], m[3], m[4]) / 12;
  return null;
}

export const safeName = (t: string): string =>
  t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'Project';

export const slug = (t: string): string =>
  t.replace(/×/g, 'x').replace(/"/g, 'in').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'fitting';
