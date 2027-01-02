export const whole = (n: number): string => Math.round(n).toLocaleString('en-CA');

/** Inches to the nearest 1/16, e.g. 32 1/2" */
export function inch(v: number): string {
  const n = Math.round(Math.abs(v) * 16), w = Math.floor(n / 16);
  let a = n % 16, b = 16;
  while (a && a % 2 === 0) { a /= 2; b /= 2; }
  return (v < 0 && n ? '-' : '') + (w || !a ? String(w) : '') + (a ? (w ? ' ' : '') + a + '/' + b : '') + '"';
}

let inches = false;
/** Write and read every length in inches only (DUCT WORX's usual way), or in feet and inches. */
export const setInches = (on: boolean): void => { inches = on; };
export const inInches = (): boolean => inches;
/** ", ft" in a label says ", in" when lengths are in inches. */
export const unitLabel = (label: string): string => (inches ? label.replace(/, ft\b(?![/²])/g, ', in') : label);

/** Feet as 12' 6" for labels, or as 150" when lengths are in inches. */
export function feet(v: number): string {
  if (inches) return inch(v * 12);
  const total = Math.round(Math.abs(v) * 12 * 16) / 16, f = Math.floor(total / 12), i = total - f * 12;
  return (v < 0 && total ? '-' : '') + f + "'" + (i ? ' ' + inch(i) : '');
}

/** Reads typed lengths, in feet: 12, 12.5, 12' 6, 12'6" or 6". When lengths are in inches, a bare number is inches: 150. */
export function parseFeet(s: string): number | null {
  const t = s.trim();
  let m = t.match(/^(\d+(?:\.\d+)?)\s*"$/);
  if (m) return +m[1] / 12;
  m = t.match(/^(\d*\.?\d+)\s*('|ft)?$/i);
  if (m) return m[2] || !inches ? +m[1] : +m[1] / 12;
  /* in inches, 6 1/2 needs no quote */
  if (inches) { const f = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/); if (f && +f[3]) return ((f[1] ? +f[1] : 0) + +f[2] / +f[3]) / 12; }
  /* inches can carry a fraction, as the labels show them: 14' 1 11/16" or 6 1/2" */
  const ins = (w?: string, a?: string, b?: string) => (w ? +w : 0) + (a ? +a / +b! : 0);
  m = t.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)\s*"$/);
  if (m && +m[3]) return ins(m[1], m[2], m[3]) / 12;
  /* whole inches only when a space, a quote or the end follows, so 42' 11/16" is not read as 42' 1 1/16" */
  m = t.match(/^(\d+)\s*(?:'|ft|-)\s*(?:(\d+(?:\.\d+)?)(?=\s|"|$))?\s*(?:(\d+)\/(\d+))?\s*"?$/i);
  if (m && (m[2] || m[3]) && (!m[3] || +m[4])) return +m[1] + ins(m[2], m[3], m[4]) / 12;
  return null;
}

/**
 * What was typed in a box that shows inches for a value kept in feet, as feet: 150, 150 1/2, 12' 6 or 6" read as they
 * would in a drawing box, and a minus number is inches below the floor. Anything else is handed back as typed, to be refused.
 */
export function typedToFeet(v: string): string {
  const t = v.trim(), f = t === '' ? null : parseFeet(t), r = (n: number) => String(Math.round(n * 1e9) / 1e9);
  return f !== null ? r(f) : t !== '' && isFinite(+t) ? r(+t / 12) : v;
}

export const safeName = (t: string): string =>
  t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'Project';

export const slug = (t: string): string =>
  t.replace(/×/g, 'x').replace(/"/g, 'in').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'fitting';
