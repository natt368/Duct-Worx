/* Drawings are lists of lines and text, painted to the screen or to a PDF. Ported from prototype.html. */
import type { Calc } from './calc';
import type { Fitting, Pt2, Pt3 } from './fittings';
import { inch, whole } from './format';
import type { JobFitting, MatRow } from './report';
import { SAFETY, TEST_PIECE } from './safety';
import { ITEM_NAME, type Project } from './types';

export type Style = 'cut' | 'net' | 'bend' | 'dim' | 'face' | 'room';
export type LineOp = { p: Pt2[]; z?: 1; s: Style; f?: number };
export type TextOp = { t: string; x: number; y: number; sz: number; a?: 'middle' | 'end'; r?: 1 };
export type Op = LineOp | TextOp;

export function iso(b: Fitting, w: number, h: number, fs: number, yaw = -0.6, pit = 0.5): Op[] {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
  const pr = ([x, y, z]: Pt3): Pt3 => { const a = x * cy - y * sy, q = x * sy + y * cy; return [a, -(z * cp + q * sp), q * cp - z * sp]; };
  const F = b.F.map((f) => f.map(pr)), all = F.flat(), x = all.map((p) => p[0]), y = all.map((p) => p[1]);
  const x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y), m = fs * 2.4;
  const k = Math.min((w - 2 * m) / (x1 - x0 || 1), (h - 2 * m) / (y1 - y0 || 1));
  const X = (p: Pt3): Pt2 => [w / 2 + (p[0] - (x0 + x1) / 2) * k, h / 2 + (p[1] - (y0 + y1) / 2) * k];
  return [
    ...F.map((f) => {
      const u = f[1].map((v, i) => v - f[0][i]), v = f[f.length - 1].map((z, i) => z - f[0][i]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1, s = Math.abs(n[0] * 0.35 - n[1] * 0.75 - n[2] * 0.55) / l;
      return { d: f.reduce((a, p) => a + p[2], 0) / f.length, op: { p: f.map(X), z: 1 as const, s: 'face' as const, f: Math.min(1, 0.42 + 0.55 * s) } };
    }).sort((a, c) => c.d - a.d).map((z) => z.op),
    ...b.M.map(([p, t]): Op => { const q = X(pr(p)); return { t, x: q[0], y: q[1] + fs * 0.35, sz: fs, a: 'middle' }; }),
  ];
}

export function flat(b: Fitting, w: number, h: number, fs: number): Op[] {
  const L = fs * 2.2, T = fs * 2, Bm = fs * 2, G = fs;
  const pack = (s: number) => {
    let x = G, y = G, row = 0;
    const o: Pt2[] = [];
    for (const p of b.P) {
      const cw = Math.max(p.w * s + L, fs * 0.56 * (p.name.length + 8) + L), ch = p.h * s + T + Bm;
      if (x + cw > w - G && x > G) { x = G; y += row; row = 0; }
      if (x + cw > w - G || y + ch > h) return null;
      o.push([x + L, y + T]);
      x += cw + G;
      row = Math.max(row, ch + G * 0.4);
    }
    return o;
  };
  let lo = 0, hi = 200, at: Pt2[] | null = null;
  for (let i = 0; i < 44; i++) { const m = (lo + hi) / 2, o = pack(m); if (o) { lo = m; at = o; } else hi = m; }
  if (!at) return [];
  const s = lo, ops: Op[] = [], pos = at;
  b.P.forEach((p, i) => {
    const [x, y] = pos[i], X = (q: Pt2): Pt2 => [x + (q[0] - p.x) * s, y + (p.y + p.h - q[1]) * s], W = p.w * s, H = p.h * s;
    const line = (a: Pt2, c: Pt2) => ops.push({ p: [a, c], s: 'dim' });
    ops.push({ p: p.cut.map(X), z: 1, s: 'cut' });
    if (p.al.some(Boolean)) ops.push({ p: p.pts.map(X), z: 1, s: 'net' });
    p.bends.forEach((l) => ops.push({ p: l.map(X), s: 'bend' }));
    ops.push({ t: p.name + (p.hole ? '' : `, cut ${p.qty}`), x, y: y - fs * 0.6, sz: fs });
    const yb = y + H + fs * 0.6, xl = x - fs * 0.6;
    line([x, yb], [x + W, yb]); line([x, yb - 3], [x, yb + 3]); line([x + W, yb - 3], [x + W, yb + 3]);
    line([xl, y], [xl, y + H]); line([xl - 3, y], [xl + 3, y]); line([xl - 3, y + H], [xl + 3, y + H]);
    ops.push({ t: inch(p.w), x: x + W / 2, y: yb + fs * 1.05, sz: fs * 0.92, a: 'middle' }, { t: inch(p.h), x: xl - fs * 0.35, y: y + H / 2, sz: fs * 0.92, a: 'middle', r: 1 });
  });
  return ops;
}

/* PDF pages: letter, landscape (792 × 612 points) */
const safetyLine = (): Op => ({ t: SAFETY + ' ' + TEST_PIECE, x: 396, y: 602, sz: 7, a: 'middle' });

export function fittingSheet(q: JobFitting & { b: Fitting }, p: Project, date: string): Op[] {
  const o: Op[] = [], b = q.b, s = p.settings;
  const mv = (l: Op[], x: number, y: number): Op[] => l.map((z) => ('p' in z ? { ...z, p: z.p.map((v): Pt2 => [v[0] + x, v[1] + y]) } : { ...z, x: z.x + x, y: z.y + y }));
  const t = (text: string, x: number, y: number, sz = 9, a?: 'end') => o.push({ t: text, x, y, sz, a });
  o.push({ p: [[24, 24], [768, 24], [768, 588], [24, 588]], z: 1, s: 'cut' }, { p: [[24, 540], [768, 540]], s: 'cut' }, { p: [[264, 24], [264, 540]], s: 'dim' });
  o.push(...mv(iso(b, 232, 190, 9), 28, 30), ...mv(flat(b, 496, 506, 9), 268, 30));
  let y = 236;
  for (const [k, v] of [...b.K, ...b.P.filter((z) => !z.hole).map((z): [string, string] => [z.name + ' blank', inch(z.w) + ' × ' + inch(z.h)])]) {
    t(k, 32, y, 8); t(v, 256, y, 8, 'end'); y += 11.5;
  }
  if (b.S) {
    y += 8; t(b.S[0], 32, y, 9); y += 12;
    const rows = Math.floor((534 - y) / 10), two = b.S[1].length > rows;
    b.S[1].slice(0, rows * (two ? 2 : 1)).forEach((r, i) => {
      const c = Math.floor(i / rows), x = 32 + c * 114, yy = y + (i % rows) * 10;
      const l = two ? r[0].replace('Corner ', '').replace(' to round point ', ' to ') : r[0];
      t(l, x, yy, 7); t(r[1], x + (two ? 106 : 224), yy, 7, 'end');
    });
  }
  t(q.label, 34, 558, 14); t(`Make ${q.qty}`, 34, 576, 10); t(p.name, 500, 556, 10);
  t(`${s.gauge} ga galvanized. Seams ${inch(s.seam)}, ends ${inch(s.end)}. Solid: cut. Thin: finished size. Dashed: bend.`, 240, 576, 8);
  t(date, 760, 556, 9, 'end');
  o.push(safetyLine());
  return o;
}

export function planSheet(p: Project, c: Calc, date: string): Op[] {
  const o: Op[] = [], s = p.settings, k = Math.min(690 / s.length, 470 / s.width);
  const X = (v: { x: number; y: number }): Pt2 => [396 - (s.length * k) / 2 + v.x * k, 290 - (s.width * k) / 2 + v.y * k];
  const box = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }].map(X);
  const t = (text: string, v: { x: number; y: number }, dx: number, dy: number, sz = 7, r?: 1) => { const z = X(v); o.push({ t: text, x: z[0] + dx, y: z[1] + dy, sz, a: 'middle', r }); };
  p.rooms.forEach((r) => { o.push({ p: box(r.x, r.y, r.w, r.h), z: 1, s: 'room', f: 0.93 }); t(r.name, { x: r.x + r.w / 2, y: r.y }, 0, 11, 8); });
  o.push({ p: box(0, 0, s.length, s.width), z: 1, s: 'cut' });
  p.openings.forEach((w) => o.push({ p: w.vertical ? box(w.x - 0.3, w.y - w.width / 2, 0.6, w.width) : box(w.x - w.width / 2, w.y - 0.3, w.width, 0.6), z: 1, s: 'cut', f: 1 }));
  c.E.forEach((e) => o.push({ p: e.poly.map(X), z: 1, s: 'face', f: 0.86 }));
  c.shapes.forEach((q) => o.push({ p: q.p.map(X), z: 1, s: 'face', f: 0.68 }));
  c.E.forEach((e) => {
    const v = e.a.x === e.b.x, d = Math.max((e.s.w / 24) * k, 2) + 4;
    if (e.net * k > 24) { if (v) t(e.s.t, e.mid, d + 5, 0, 7, 1); else t(e.s.t, e.mid, 0, -d); }
  });
  p.items.forEach((i) => {
    const z = i.type === 'unit' ? 5 : 2;
    o.push({ p: box(i.x - z / 2, i.y - z / 2, z, z), z: 1, s: 'cut', f: i.type === 'unit' ? 0.55 : 1 });
    t(`${i.type === 'out' ? '' : ITEM_NAME[i.type] + ' '}${whole(i.cfm)} CFM`, i, 0, (z * k) / 2 + 9);
    if (i.name) t(i.name, i, 0, (-z * k) / 2 - 4);
  });
  o.push({ t: p.name + ': duct plan', x: 28, y: 576, sz: 14 }, { t: `${s.length} × ${s.width} ft. ${date}. Not to a standard scale.`, x: 764, y: 576, sz: 9, a: 'end' }, safetyLine());
  return o;
}

export function materialSheets(rows: MatRow[]): Op[][] {
  const pages: Op[][] = [];
  for (let i = 0; i < rows.length || !i; i += 36) {
    const o: Op[] = [{ t: 'Material list', x: 36, y: 48, sz: 16 }];
    rows.slice(i, i + 36).forEach((m, n) => {
      const y = 74 + n * 13.5;
      o.push({ t: m[0], x: 36, y, sz: 9 }, { t: m[1], x: 600, y, sz: 9, a: 'end' }, { t: m[2], x: 750, y, sz: 9, a: 'end' }, { p: [[36, y + 4], [750, y + 4]], s: 'dim' });
    });
    o.push(safetyLine());
    pages.push(o);
  }
  return pages;
}
