/* Drawings are lists of lines and text, painted to the screen or to a PDF. Ported from prototype.html. */
import type { Calc } from './calc';
import { blows, faceOf } from './calc';
import { extent } from './edit';
import type { Fitting, Pt2, Pt3 } from './fittings';
import { feet, inInches, inch, whole } from './format';
import { SHEET_WIDTH, type Layout } from './nest';
import type { JobFitting, MatRow } from './report';
import { DUST_SAFETY, SAFETY, TEST_PIECE } from './safety';
import { solids } from './solid';
import { dustBin, housing, itemName, openingRise, type Project } from './types';
import { TY } from './fittings';
import { joinSpots } from './report';

export type Style = 'cut' | 'net' | 'bend' | 'dim' | 'face' | 'room' | 'solid';
export type LineOp = { p: Pt2[]; z?: 1; s: Style; f?: number };
export type TextOp = { t: string; x: number; y: number; sz: number; a?: 'middle' | 'end'; r?: 1 };
export type Op = LineOp | TextOp;

export function iso(b: Fitting, w: number, h: number, fs: number, yaw = -0.6, pit = 0.5): Op[] {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
  const pr = ([x, y, z]: Pt3): Pt3 => { const a = x * cy - y * sy, q = x * sy + y * cy; return [a, -(z * cp + q * sp), q * cp - z * sp]; };
  const F = [...(b.G ?? []), ...b.F].map((f) => f.map(pr)), all = F.flat(), x = all.map((p) => p[0]), y = all.map((p) => p[1]);
  const x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y), m = fs * 2.4;
  const k = Math.min((w - 2 * m) / (x1 - x0 || 1), (h - 2 * m) / (y1 - y0 || 1));
  const X = (p: Pt3): Pt2 => [w / 2 + (p[0] - (x0 + x1) / 2) * k, h / 2 + (p[1] - (y0 + y1) / 2) * k];
  /* on a branch, a face seen from inside the duct is drawn darker, so openings look open */
  const inside = [...(b.G ?? []).map(() => [1, 0, 0] as Pt3), ...b.F.map(() => b.A)], raw = [...(b.G ?? []), ...b.F];
  const hollow = (i: number, n: number[]) => {
    const a = inside[i];
    if (!a) return false;
    const c = [0, 1, 2].map((k) => raw[i].reduce((s, p) => s + p[k], 0) / raw[i].length), t = c[0] * a[0] + c[1] * a[1] + c[2] * a[2];
    const out = pr([c[0] - a[0] * t, c[1] - a[1] * t, c[2] - a[2] * t]), toward = n[2] > 0 ? -1 : 1;
    return toward * (n[0] * out[0] + n[1] * out[1] + n[2] * out[2]) < 0;
  };
  return [
    ...F.flatMap((f, i) => {
      const u = f[1].map((v, k) => v - f[0][k]), v = f[f.length - 1].map((z, k) => z - f[0][k]);
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n) || 1, s = Math.abs(n[0] * 0.35 - n[1] * 0.75 - n[2] * 0.55) / l, open = hollow(i, n), shade = open ? 0.16 + 0.2 * s : Math.min(1, 0.42 + 0.55 * s);
      const face = (p: Pt3[], layer: number) => ({ layer, d: p.reduce((a, q) => a + q[2], 0) / p.length, op: { p: p.map(X), z: 1 as const, s: 'face' as const, f: shade } });
      /*
       * A branch stands on the outside of its main. Seen from above, what faces you goes over the main; of the far wall, the half
       * by the saddle goes under it and the half by the mouth over it. Seen from below, the main covers the whole branch.
       */
      if (!b.G || i < b.G.length || i - b.G.length >= (b.over ?? b.F.length)) return [face(f, 0)];
      if (pit < 0) return [face(f, -1)];
      if (!open || f.length !== 4) return [face(f, 2)];
      const half = (p: Pt3, q: Pt3): Pt3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], l1 = half(f[1], f[2]), l0 = half(f[0], f[3]);
      return [face([f[0], f[1], l1, l0], -1), face([l0, l1, f[2], f[3]], 1)];
    }).sort((a, c) => a.layer - c.layer || c.d - a.d).map((z) => z.op),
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

const dustLine = (p: Project): Op[] => (p.settings.system === 'dust' ? [{ t: DUST_SAFETY, x: 396, y: 592, sz: 7, a: 'middle' }] : []);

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
  const o: Op[] = [], s = p.settings, b = extent(p), k = Math.min(690 / (b.x1 - b.x0), 470 / (b.y1 - b.y0));
  const X = (v: { x: number; y: number }): Pt2 => [396 + (v.x - (b.x0 + b.x1) / 2) * k, 290 + (v.y - (b.y0 + b.y1) / 2) * k];
  const box = (x: number, y: number, w: number, h: number) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }].map(X);
  const t = (text: string, v: { x: number; y: number }, dx: number, dy: number, sz = 7, r?: 1) => { const z = X(v); o.push({ t: text, x: z[0] + dx, y: z[1] + dy, sz, a: 'middle', r }); };
  p.rooms.forEach((r) => { o.push({ p: box(r.x, r.y, r.w, r.h), z: 1, s: 'room', f: 0.93 }); t(r.name, { x: r.x + r.w / 2, y: r.y }, 0, 11, 8); });
  o.push({ p: box(0, 0, s.length, s.width), z: 1, s: 'cut' });
  p.openings.forEach((w) => {
    if (w.kind === 'floor') {
      const h = w.height ?? 2;
      o.push({ p: box(w.x - w.width / 2, w.y - h / 2, w.width, h), z: 1, s: 'bend' }, { p: [X({ x: w.x - w.width / 2, y: w.y - h / 2 }), X({ x: w.x + w.width / 2, y: w.y + h / 2 })], z: 1, s: 'dim' });
      t(w.name || 'Floor hole', { x: w.x, y: w.y + h / 2 }, 0, 9, 6);
    } else o.push({ p: w.vertical ? box(w.x - 0.3, w.y - w.width / 2, 0.6, w.width) : box(w.x - w.width / 2, w.y - 0.3, w.width, 0.6), z: 1, s: 'cut', f: w.kind === 'window' ? 0.4 : 1 });
  });
  c.E.forEach((e) => o.push({ p: e.poly.map(X), z: 1, s: 'face', f: 0.86 }));
  c.shapes.forEach((q) => o.push({ p: q.p.map(X), z: 1, s: 'face', f: 0.68 }));
  c.E.forEach((e) => {
    const v = e.a.x === e.b.x, d = Math.max((e.s.w / 24) * k, 2) + 4;
    if (e.net * k > 24) { if (v) t(e.s.t, e.mid, d + 5, 0, 7, 1); else t(e.s.t, e.mid, 0, -d); }
  });
  /* fittings made in Fittings and put on the plan */
  p.extraFittings.forEach((q) => {
    if (!q.at) return;
    const across = (q.par.D ?? q.par.W ?? q.par.A ?? 12) / 12, long = (q.par.L ?? q.par.H ?? q.par.D ?? 12) / 12;
    o.push({ p: box(q.at.x - long / 2, q.at.y - across / 2, long, across), z: 1, s: 'cut', f: 0.68 });
    t(q.name || TY[q.type]?.n || 'Fitting', q.at, 0, (-across * k) / 2 - 4, 6);
  });
  c.louvers.forEach((l) => t(`louver, air ${l.flow}`, l.n, 0, -8, 6));
  p.items.forEach((i) => {
    if (i.type === 'damper') { t('FD', i, 0, 3, 6); return; }
    const face = i.type === 'out' ? faceOf(i) : null;
    const w = face?.w ?? (i.type === 'unit' ? housing(i).w : 2), z = face?.d ?? (i.type === 'unit' ? housing(i).d : 2);
    o.push({ p: box(i.x - w / 2, i.y - z / 2, w, z), z: 1, s: 'cut', f: i.type === 'unit' ? 0.55 : 1 });
    t(`${i.type === 'out' ? '' : itemName(s, i.type) + ' '}${whole(i.cfm)} CFM`, i, 0, (z * k) / 2 + 9);
    if (i.name) t(i.name, i, 0, (-z * k) / 2 - 4);
    const sizes = i.type === 'fan' ? [i.open && `inlet ${i.open}`, i.out && `outlet ${i.out}`].filter(Boolean).join(', ') : '';
    if (sizes) t(sizes, i, 0, (z * k) / 2 + 17, 6);
    const go = i.type === 'out' ? null : blows(p, i);
    if (go && (go.x || go.y)) {
      /* an arrow just past the symbol */
      const tip = (d: number, side: number) => X({ x: i.x + go.x * d - go.y * side, y: i.y + go.y * d + go.x * side });
      const r = w / 2;
      o.push({ p: [tip(r + 0.4, 0.15), tip(r + 2, 0.15), tip(r + 2, 0.7), tip(r + 3.2, 0), tip(r + 2, -0.7), tip(r + 2, -0.15), tip(r + 0.4, -0.15)], z: 1, s: 'cut', f: 0.2 });
    }
  });
  o.push({ t: p.name + ': duct plan', x: 28, y: 576, sz: 14 }, { t: `${feet(s.length)} × ${feet(s.width)}. ${date}. Not to a standard scale.`, x: 764, y: 576, sz: 9, a: 'end' }, safetyLine(), ...dustLine(p));
  /* a collector's dust bin, drawn as a circle where it stands */
  for (const i of p.items) {
    const b = i.type === 'unit' ? dustBin(i, i.z ?? c.E.find((e) => e.from.x === i.x && e.from.y === i.y)?.z ?? s.ductElevation, p) : null;
    if (b) o.push({ p: Array.from({ length: 24 }, (_, n): Pt2 => X({ x: b.x + (b.d / 2) * Math.cos((n * Math.PI) / 12), y: b.y + (b.d / 2) * Math.sin((n * Math.PI) / 12) })), z: 1, s: b.under ? 'dim' : 'cut' });
  }
  /* each fitting's connection, small, just above it */
  if (k >= 4) {
    const put: { x: number; y: number }[] = [];
    for (const q of joinSpots(p, c, false)) {
      const [x, y] = X(q), wide = q.text.length * 1.6 + 6;
      if (put.some((v) => Math.abs(v.x - x) < wide && Math.abs(v.y - y) < 8)) continue;
      put.push({ x, y });
      t(q.text, q, 0, -7, 5.5);
    }
  }
  if (s.join) o.push({ t: `Connections: ${s.join.toLowerCase()} unless marked`, x: 36, y: 560, sz: 7 });
  return o;
}

export function materialSheets(rows: MatRow[], title = 'Material list'): Op[][] {
  /* a long line (a fitting with a note) wraps under itself, clear of the amount and weight */
  const wrap = (t: string): string[] => {
    const out: string[] = [];
    let line = '';
    for (const w of t.split(' ')) {
      if (line && (line + ' ' + w).length > 96) { out.push(line); line = w; } else line = line ? line + ' ' + w : w;
    }
    return [...out, line];
  };
  const lines = rows.flatMap((m) => wrap(m[0]).map((t, i): MatRow => [t, i ? '' : m[1], i ? '' : m[2]]));
  const pages: Op[][] = [];
  for (let i = 0; i < lines.length || !i; i += 36) {
    const o: Op[] = [{ t: title, x: 36, y: 48, sz: 16 }, { t: 'Amount', x: 600, y: 62, sz: 8, a: 'end' }, { t: 'Weight', x: 750, y: 62, sz: 8, a: 'end' }];
    lines.slice(i, i + 36).forEach((m, n) => {
      const y = 78 + n * 13.5;
      o.push({ t: m[0], x: 36, y, sz: 9 }, { t: m[1], x: 600, y, sz: 9, a: 'end' }, { t: m[2], x: 750, y, sz: 9, a: 'end' }, { p: [[36, y + 4], [750, y + 4]], s: 'dim' });
    });
    o.push({ t: `Page ${i / 36 + 1} of ${Math.max(1, Math.ceil(lines.length / 36))}`, x: 750, y: 48, sz: 9, a: 'end' }, safetyLine());
    pages.push(o);
  }
  return pages;
}

/** The whole job seen from a corner, for the PDF: far faces first, so near ones cover them. */
export function viewSheet(p: Project, c: Calc, date: string): Op[] {
  const s = p.settings, yaw = -0.6, pit = 0.62;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
  /* plan y grows toward the viewer, so it is flipped to keep left and right true */
  const turn = (x: number, y: number, z: number): Pt3 => { const a = x * cy + y * sy, q = x * sy - y * cy; return [a, -(z * cp + q * sp), q * cp - z * sp]; };
  const L = s.length, W = s.width, H = s.wallHeight;
  const corners = [0, L].flatMap((x) => [0, W].flatMap((y) => [0, H].map((z) => turn(x, y, z))));
  const xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]);
  const k = Math.min(720 / (Math.max(...xs) - Math.min(...xs)), 500 / (Math.max(...ys) - Math.min(...ys)));
  const at = (q: Pt3): Pt2 => [396 + (q[0] - (Math.max(...xs) + Math.min(...xs)) / 2) * k, 296 + (q[1] - (Math.max(...ys) + Math.min(...ys)) / 2) * k];
  const line = (pts: [number, number, number][], style: Style, closed?: 1): Op => ({ p: pts.map((v) => at(turn(...v))), s: style, ...(closed && { z: 1 as const }) });
  const floor = (x: number, y: number, w: number, h: number, z = 0): [number, number, number][] => [[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z]];

  const o: Op[] = [line(floor(0, 0, L, W), 'cut', 1), line(floor(0, 0, L, W, H), 'dim', 1)];
  for (const [x, y] of [[0, 0], [L, 0], [L, W], [0, W]]) o.push(line([[x, y, 0], [x, y, H]], 'dim'));
  for (const r of p.rooms) o.push(line(floor(r.x, r.y, r.w, r.h), 'room', 1));

  const faces: { d: number; op: Op }[] = [];
  const face = (pts: Pt3[], tone: number) => {
    const v = pts.map((q) => turn(...q));
    faces.push({ d: v.reduce((a, q) => a + q[2], 0) / v.length, op: { p: v.map(at), z: 1, s: 'solid', f: tone } });
  };
  for (const part of solids(p, c)) {
    const point = (i: number): Pt3 => [part.positions[i * 3], part.positions[i * 3 + 1], part.positions[i * 3 + 2]];
    for (let i = 0; i < part.index.length; i += 6) {
      const q = [0, 1, 2, 5].map((j) => point(part.index[i + j]));
      const u = q[1].map((n, j) => n - q[0][j]), w = q[3].map((n, j) => n - q[0][j]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const light = Math.abs(n[0] * 0.35 - n[1] * 0.45 + n[2] * 0.82) / (Math.hypot(...n) || 1);
      face(q, Math.min(0.95, (part.kind === 'duct' ? 0.5 : 0.32) + 0.4 * light));
    }
  }
  o.push(...faces.sort((a, b) => b.d - a.d).map((f) => f.op));

  const label = (text: string, x: number, y: number, z: number) => { const q = at(turn(x, y, z)); o.push({ t: text, x: q[0], y: q[1], sz: 7, a: 'middle' }); };
  const seen = new Set<string>();
  for (const e of c.E) {
    if (seen.has(e.duct + e.s.t) || e.net < 2) continue;
    seen.add(e.duct + e.s.t);
    label(e.s.t, e.mid.x, e.mid.y, e.z + (e.s.h ?? e.s.w) / 24 + 1.2);
  }
  /* a box as its outline: the bottom, the top and the four upright edges */
  const box = (x: number, y: number, z: number, w: number, d: number, h: number, st: Style = 'cut') => {
    o.push(line(floor(x, y, w, d, z), st, 1), line(floor(x, y, w, d, z + h), st, 1));
    for (const [a, b] of [[x, y], [x + w, y], [x + w, y + d], [x, y + d]]) o.push(line([[a, b, z], [a, b, z + h]], st));
  };
  /* doors, windows and louvers on their wall; holes on the floor */
  for (const w of p.openings) {
    if (w.kind === 'floor') { const h = w.height ?? 2; o.push(line(floor(w.x - w.width / 2, w.y - h / 2, w.width, h), 'bend', 1)); continue; }
    const r = openingRise(w), a = w.vertical ? [w.x, w.y - w.width / 2] : [w.x - w.width / 2, w.y], b = w.vertical ? [w.x, w.y + w.width / 2] : [w.x + w.width / 2, w.y];
    o.push(line([[a[0], a[1], r.sill], [b[0], b[1], r.sill], [b[0], b[1], r.sill + r.height], [a[0], a[1], r.sill + r.height]], 'dim', 1));
  }
  /* each unit, collector, fan and damper at its real size and height, as in the 3D view */
  const runZ = (i: { x: number; y: number }) => c.E.find((e) => (e.from.x === i.x && e.from.y === i.y) || (e.to?.x === i.x && e.to?.y === i.y))?.z;
  for (const i of p.items) {
    if (i.type === 'out') continue;
    const z = i.z ?? runZ(i) ?? (i.type === 'fan' ? H - 2 : s.ductElevation);
    if (i.type === 'damper') { box(i.x - 0.3, i.y - 0.3, z - 0.3, 0.6, 0.6, 0.6); label(i.name || 'Fire damper', i.x, i.y, z + 1.2); continue; }
    if (i.type === 'unit') {
      const h = housing(i), base = i.top && i.z === undefined ? 0 : Math.max(0, z - h.h / 2);
      box(i.x - h.w / 2, i.y - h.d / 2, base, h.w, h.d, h.h);
      const bin = dustBin(i, z, p);
      if (bin) {
        const ring = (zz: number) => Array.from({ length: 16 }, (_, n): [number, number, number] => [bin.x + (bin.d / 2) * Math.cos((n * Math.PI) / 8), bin.y + (bin.d / 2) * Math.sin((n * Math.PI) / 8), zz]);
        o.push(line(ring(0), 'cut', 1), line(ring(bin.h), 'cut', 1));
        label('Dust bin', bin.x, bin.y, bin.h + 0.8);
      }
      label(`${i.name || itemName(s, i.type)} ${whole(i.cfm)} CFM`, i.x, i.y, base + h.h + 1);
      continue;
    }
    box(i.x - 1.2, i.y - 1.2, z - 0.5, 2.4, 2.4, 1);
    label(`${i.name || itemName(s, i.type)} ${whole(i.cfm)} CFM`, i.x, i.y, z + 2);
  }
  /* fittings made in Fittings and put on the plan */
  for (const q of p.extraFittings) {
    if (!q.at) continue;
    const across = (q.par.D ?? q.par.W ?? q.par.A ?? 12) / 12, z = q.at.z ?? s.ductElevation;
    box(q.at.x - across / 2, q.at.y - across / 2, z - across / 2, across, across, across);
    label(q.name || TY[q.type]?.n || 'Fitting', q.at.x, q.at.y, z + across / 2 + 1);
  }
  for (const r of p.rooms) if (r.name) label(r.name, r.x + r.w / 2, r.y + r.h / 2, 0.5);
  o.push({ t: p.name + ': 3D view', x: 28, y: 576, sz: 14 }, { t: date, x: 764, y: 576, sz: 9, a: 'end' }, safetyLine(), ...dustLine(p));
  return o;
}

/** One sheet of metal with its pieces. Drawn to fit a letter page. */
export function metalSheet(l: Layout, i: number, gauge: number): Op[] {
  const k = Math.min(736 / l.length, 470 / SHEET_WIDTH), x0 = 396 - (l.length * k) / 2, y0 = 70;
  const at = ([x, y]: Pt2): Pt2 => [x0 + x * k, y0 + (SHEET_WIDTH - y) * k];
  const o: Op[] = [
    { t: `Sheet ${i + 1} of ${l.sheets.length}: ${inInches() ? '48" × ' + l.length + '"' : '4 × ' + l.length / 12 + ' ft'}, ${gauge} ga`, x: 28, y: 40, sz: 14 },
    { p: [[0, 0], [l.length, 0], [l.length, SHEET_WIDTH], [0, SHEET_WIDTH]].map((q) => at(q as Pt2)), z: 1, s: 'room' },
  ];
  for (const q of l.sheets[i]) {
    o.push({ p: q.cut.map(at), z: 1, s: 'cut' });
    q.bends.forEach((b) => o.push({ p: b.map(at), s: 'bend' }));
    const c = at([q.x + q.w / 2, q.y + q.h / 2]);
    if (q.w * k > 40 && q.h * k > 9) o.push({ t: (q.name + ': ' + q.label).slice(0, Math.floor((q.w * k) / 4)), x: c[0], y: c[1] + 2, sz: 6.5, a: 'middle' });
  }
  o.push(safetyLine());
  return o;
}
