/* The fitting shop, ported from prototype.html: each type builds flat pieces (inches) and a 3D shell. */
import { inch } from './format';
import type { Params } from './types';

export type Pt2 = [number, number];
export type Pt3 = [number, number, number];
export interface RawPiece { name: string; qty: number; pts: Pt2[]; al: number[]; bends?: Pt2[][]; hole?: 1; k?: string }
export interface Piece extends RawPiece { bends: Pt2[][]; cut: Pt2[]; x: number; y: number; w: number; h: number }
export interface Built {
  P: RawPiece[];
  F: Pt3[][];
  K: [string, string][];
  S?: [string, [string, string][]];
  M: [Pt3, string][];
}
export interface Fitting extends Omit<Built, 'P'> { P: Piece[]; area: number }
type Field = [key: string, label: string, def: number, fromPlan?: 1];
export interface FittingType { n: string; f: Field[]; b: (par: Params, seam: number, end: number) => Built }

const PI = Math.PI;
const rad = (a: number) => (a * PI) / 180;
const need = (ok: unknown, t: string) => { if (!ok) throw Error(t); };

/* runs: chains of points sharing end points, each with its own allowance, anticlockwise */
type Run = [Pt2[], number];
function poly(...runs: Run[]): { pts: Pt2[]; al: number[] } {
  const pts: Pt2[] = [], al: number[] = [];
  for (const [r, a] of runs)
    for (let i = 0; i < r.length - 1; i++)
      if (Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]) > 1e-6) { pts.push(r[i]); al.push(a); }
  return { pts, al };
}

/** Adds seam and end allowances outside the finished outline, with notched corners. */
export function grow(pts: Pt2[], al: number[]): Pt2[] {
  const n = pts.length, o: Pt2[] = [];
  const U = pts.map((p, i): Pt2 => {
    const q = pts[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  });
  pts.forEach((p, i) => {
    const j = (i + n - 1) % n, u = U[j], v = U[i], a = al[j], b = al[i], c = u[0] * v[1] - u[1] * v[0];
    const P1: Pt2 = [p[0] + u[1] * a, p[1] - u[0] * a], P2: Pt2 = [p[0] + v[1] * b, p[1] - v[0] * b];
    if (c > 0.57 && a && b) o.push(P1, p, P2);
    else if (Math.abs(c) < 0.02) { o.push(P1); if (Math.abs(a - b) > 1e-9) o.push(P2); }
    else {
      const t = ((P2[0] - P1[0]) * v[1] - (P2[1] - P1[1]) * v[0]) / c;
      o.push([P1[0] + u[0] * t, P1[1] + u[1] * t]);
    }
  });
  return o;
}
export const polyArea = (p: Pt2[]): number =>
  Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);

const loft = (R: Pt3[][]): Pt3[][] =>
  R.slice(1).flatMap((b, i) => { const a = R[i]; return a.map((p, j) => { const k = (j + 1) % a.length; return [p, a[k], b[k], b[j]]; }); });
const ring = (n: number, fn: (t: number) => Pt3): Pt3[] => Array.from({ length: n }, (_, i) => fn((2 * PI * i) / n));
export const dist3 = (a: Pt3, b: Pt3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

type Step = ['b' | 't', Pt3, number?];
/** Lays a triangulated surface out flat: walk a strip of triangles between bottom (b) and top (t) lines. */
export function develop(b: Pt3, t: Pt3, steps: Step[]) {
  let p: Pt2 = [0, 0], q: Pt2 = [0, dist3(b, t)];
  const B: Pt2[] = [p], T: Pt2[] = [q], bends: Pt2[][] = [];
  steps.forEach(([w, z, arc], i) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    const e = w === 'b' ? (arc ?? dist3(z, b)) : dist3(z, b), f = w === 't' ? (arc ?? dist3(z, t)) : dist3(z, t);
    const a = (e * e - f * f + l * l) / (2 * l), h = Math.sqrt(Math.max(0, e * e - a * a));
    const n: Pt2 = [p[0] + u[0] * a + u[1] * h, p[1] + u[1] * a - u[0] * h];
    if (w === 'b') { p = n; b = z; B.push(n); } else { q = n; t = z; T.push(n); }
    if (i < steps.length - 1) bends.push([p, q]);
  });
  const m = B[B.length - 1], g = Math.atan2(m[1], m[0]);
  const R = ([x, y]: Pt2): Pt2 => [x * Math.cos(g) + y * Math.sin(g), y * Math.cos(g) - x * Math.sin(g)];
  return { B: B.map(R), T: T.map(R), bends: bends.map((z) => z.map(R)) };
}
const strip = (v: ReturnType<typeof develop>, s: number, e: [number, number], name: string, qty: number, bend: number): RawPiece => ({
  name, qty,
  ...poly([v.B, e[0]], [[v.B.at(-1)!, v.T.at(-1)!], s], [[...v.T].reverse(), e[1]], [[v.T[0], v.B[0]], s]),
  bends: bend ? v.bends : [],
});
const rects = (w: number, h: number, s: number, e: number, bx: number[] = []) => ({
  ...poly([[[0, 0], [w, 0]], e], [[[w, 0], [w, h]], s], [[[w, h], [0, h]], e], [[[0, h], [0, 0]], s]),
  bends: bx.map((x): Pt2[] => [[x, 0], [x, h]]),
});

export const TY: Record<string, FittingType> = {
  s2r: {
    n: 'Square to round',
    f: [['W', 'Square width', 20, 1], ['H', 'Square height', 14, 1], ['D', 'Round diameter', 14, 1], ['L', 'Length', 14], ['ox', 'Offset sideways', 0], ['oy', 'Offset up', 0], ['n', 'Bends per corner', 6], ['pc', 'Pieces (1 or 2)', 2]],
    b({ W, H, D, L, ox, oy, n, pc }, s, e) {
      need(W > 0 && H > 0 && D > 0 && L > 0, 'Sizes and length must be more than 0.');
      n = Math.min(16, Math.max(2, Math.round(n)));
      const r = D / 2;
      const A = (i: number): Pt3 => [ox + r * Math.cos((i * PI) / 2 / n), oy + r * Math.sin((i * PI) / 2 / n), L];
      const c: Pt3[] = [[W / 2, H / 2, 0], [-W / 2, H / 2, 0], [-W / 2, -H / 2, 0], [W / 2, -H / 2, 0]];
      const M: Pt3[] = [[W / 2, 0, 0], [-W / 2, 0, 0]], arc = (r * PI) / 2 / n;
      const st = (q0: number, q1: number, end: Pt3) => {
        const o: Step[] = [];
        for (let q = q0; q < q1; q++) { o.push(['b', c[q]]); for (let i = 1; i <= n; i++) o.push(['t', A(q * n + i), arc]); }
        o.push(['b', end]);
        return o;
      };
      const one = pc < 2, off = ox || oy;
      const P = one
        ? [strip(develop(M[0], A(0), st(0, 4, M[0])), s, [e, e], 'Body', 1, 1)]
        : off
          ? [strip(develop(M[0], A(0), st(0, 2, M[1])), s, [e, e], 'Half, top side', 1, 1), strip(develop(M[1], A(2 * n), st(2, 4, M[0])), s, [e, e], 'Half, bottom side', 1, 1)]
          : [strip(develop(M[0], A(0), st(0, 2, M[1])), s, [e, e], 'Half', 2, 1)];
      const F: Pt3[][] = [];
      for (let q = 0; q < 4; q++) {
        for (let i = 0; i < n; i++) F.push([c[q], A(q * n + i), A(q * n + i + 1)]);
        F.push([c[q], c[(q + 1) % 4], A((q + 1) * n)]);
      }
      const sta: [string, string][] = [];
      (off ? [0, 1, 2, 3] : [0]).forEach((q) => { for (let i = 0; i <= n; i++) sta.push([`Corner ${'ABCD'[q]} to round point ${i + 1}`, inch(dist3(c[q], A(q * n + i)))]); });
      return {
        P, F,
        K: [['Square end', inch(W) + ' × ' + inch(H)], ['Round end', inch(D) + ' dia.'], ['Length', inch(L)], ['Offset', off ? inch(ox) + ' side, ' + inch(oy) + ' up' : 'Centred'], ['Seam length', inch(dist3(M[0], A(0)))], ['Round-end spacing', inch(arc)]],
        S: ['True line lengths', sta],
        M: [[[0, 0, 0], W + '×' + H], [[ox, oy, L], D + '" dia.']],
      };
    },
  },
  relb: {
    n: 'Round elbow',
    f: [['D', 'Diameter', 14, 1], ['a', 'Angle, degrees', 90], ['R', 'Centreline radius', 21], ['g', 'Pieces (gores)', 5]],
    b({ D, a, R, g }, s, e) {
      g = Math.round(g);
      need(D > 0 && a > 0 && a <= 180, 'Angle must be between 1 and 180.');
      need(g >= 2 && g <= 12, 'Use 2 to 12 pieces.');
      need(R >= D / 2, 'Centreline radius must be at least half the diameter.');
      const al = rad(a) / (g - 1), t = Math.tan(al / 2), r = D / 2, N = 72;
      const h = (i: number) => t * (R - r * Math.cos((2 * PI * i) / N)), x = (i: number) => (PI * D * i) / N;
      const I = [...Array(N + 1).keys()];
      need(al < PI * 0.95, 'Add more pieces for this angle.');
      const top = I.map((i): Pt2 => [x(i), h(i)]);
      const P: RawPiece[] = [{ name: 'End gore', qty: 2, ...poly([[[0, 0], [PI * D, 0]], e], [[[PI * D, 0], top[N]], s], [[...top].reverse(), s], [[top[0], [0, 0]], s]) }];
      if (g > 2) P.push({ name: 'Middle gore', qty: g - 2, ...poly([I.map((i): Pt2 => [x(i), -h(i)]), s], [[[PI * D, -h(N)], top[N]], s], [[...top].reverse(), s], [[top[0], [0, -h(0)]], s]) });
      const at = [0, ...Array.from({ length: g - 1 }, (_, i) => al * (i + 0.5)), rad(a)];
      const F = loft(at.map((p, i) => ring(36, (q) => {
        const k = (R - r * Math.cos(q)) / (i && i < at.length - 1 ? Math.cos(al / 2) : 1);
        return [k * Math.cos(p), k * Math.sin(p), r * Math.sin(q)];
      })));
      return {
        P, F,
        K: [['Diameter', inch(D)], ['Angle', a + '°'], ['Centreline radius', inch(R)], ['Throat radius', inch(R - r)], ['Stretch-out', inch(PI * D)], ['Middle gore at throat', inch(2 * h(0))], ['Middle gore at heel', inch(2 * h(N / 2))], ['Mitre angle', +((al * 90) / PI).toFixed(2) + '°']],
        S: ['Gore layout, from the throat seam', Array.from({ length: 13 }, (_, i): [string, string] => [inch(x(i * 6)) + ' along', inch(h(i * 6)) + ' from centre'])],
        M: [[[R, 0, 0], D + '" dia.'], [[R * Math.cos(rad(a)), R * Math.sin(rad(a)), 0], D + '" dia.']],
      };
    },
  },
  belb: {
    n: 'Square elbow',
    f: [['W', 'Width (in the turn)', 20, 1], ['H', 'Height', 14, 1], ['a', 'Angle, degrees', 90], ['T', 'Throat radius', 10]],
    b({ W, H, a, T }, s, e) {
      need(W > 0 && H > 0 && a > 0 && a <= 180 && T >= 0, 'Check the sizes. Angle runs from 1 to 180.');
      const A = rad(a), N = Math.max(8, Math.ceil(a / 3)), I = [...Array(N + 1).keys()];
      const pt = (q: number, i: number): Pt2 => [q * Math.cos((A * i) / N), q * Math.sin((A * i) / N)];
      const o = I.map((i) => pt(T + W, i)), n = I.map((i) => pt(T, i));
      const P: RawPiece[] = [
        { name: 'Cheek', qty: 2, ...poly([o, s], [[o[N], n[N]], e], [[...n].reverse(), s], [[n[0], o[0]], e]) },
        { name: 'Heel wrapper', qty: 1, ...rects((T + W) * A, H, e, s) },
      ];
      if (T > 0) P.push({ name: 'Throat wrapper', qty: 1, ...rects(T * A, H, e, s) });
      const F: Pt3[][] = [];
      for (let i = 0; i < N; i++) {
        const q = [n[i], o[i], o[i + 1], n[i + 1]];
        F.push(q.map((z): Pt3 => [...z, 0]), q.map((z): Pt3 => [...z, H]), [[...o[i], 0], [...o[i + 1], 0], [...o[i + 1], H], [...o[i], H]]);
        if (T > 0) F.push([[...n[i], 0], [...n[i + 1], 0], [...n[i + 1], H], [...n[i], H]]);
      }
      const c = T + W / 2;
      return {
        P, F,
        K: [['Duct size', inch(W) + ' × ' + inch(H)], ['Angle', a + '°'], ['Throat radius', inch(T)], ['Heel radius', inch(T + W)], ['Heel length', inch((T + W) * A)], ['Throat length', inch(T * A)], ['Turning vanes', T < W / 2 ? 'Recommended: tight throat' : 'Not usually needed']],
        M: [[[c, 0, H / 2], W + '×' + H], [[c * Math.cos(A), c * Math.sin(A), H / 2], W + '×' + H]],
      };
    },
  },
  cone: {
    n: 'Round reducer',
    f: [['A', 'Inlet diameter', 18, 1], ['B', 'Outlet diameter', 14, 1], ['L', 'Length', 12], ['ox', 'Offset', 0]],
    b({ A, B, L, ox }, s, e) {
      need(A > 0 && B > 0 && L > 0, 'Sizes and length must be more than 0.');
      const a = A / 2, b = B / 2, N = 48;
      const p = (i: number): Pt3 => [a * Math.cos((2 * PI * i) / N), a * Math.sin((2 * PI * i) / N), 0];
      const q = (i: number): Pt3 => [ox + b * Math.cos((2 * PI * i) / N), b * Math.sin((2 * PI * i) / N), L];
      let P: RawPiece[];
      if (ox) {
        const st: Step[] = [];
        for (let i = 1; i <= N; i++) st.push(['b', p(i), (PI * A) / N], ['t', q(i), (PI * B) / N]);
        P = [strip(develop(p(0), q(0), st), s, [e, e], 'Body', 1, 0)];
      } else if (Math.abs(A - B) < 1e-6) P = [{ name: 'Body', qty: 1, ...rects(PI * A, L, s, e) }];
      else {
        const D = Math.max(a, b), d = Math.min(a, b), sl = Math.hypot(L, D - d), R = (sl * D) / (D - d), w = (2 * PI * D) / R, k = 72;
        const z = (r: number, i: number): Pt2 => { const t = -PI / 2 - w / 2 + (w * i) / k; return [r * Math.cos(t), r * Math.sin(t)]; };
        const I = [...Array(k + 1).keys()], o = I.map((i) => z(R, i)), n = I.map((i) => z(R - sl, i));
        P = [{ name: 'Body', qty: 1, ...poly([o, e], [[o[k], n[k]], s], [[...n].reverse(), e], [[n[0], o[0]], s]) }];
      }
      return {
        P,
        F: loft([ring(36, (t) => [a * Math.cos(t), a * Math.sin(t), 0]), ring(36, (t) => [ox + b * Math.cos(t), b * Math.sin(t), L])]),
        K: [['Diameters', inch(A) + ' to ' + inch(B)], ['Length', inch(L)], ['Offset', ox ? inch(ox) : 'Centred'], ['Seam length', inch(dist3(p(0), q(0)))], ['Edge lengths', inch(PI * A) + ' and ' + inch(PI * B)]],
        M: [[[0, 0, 0], A + '" dia.'], [[ox, 0, L], B + '" dia.']],
      };
    },
  },
  rr: {
    n: 'Square transition',
    f: [['W', 'Inlet width', 20, 1], ['H', 'Inlet height', 14, 1], ['W2', 'Outlet width', 14, 1], ['H2', 'Outlet height', 12, 1], ['L', 'Length', 14], ['ox', 'Offset sideways', 0], ['oy', 'Offset up', 0]],
    b({ W, H, W2, H2, L, ox, oy }, s, e) {
      need(W > 0 && H > 0 && W2 > 0 && H2 > 0 && L > 0, 'Sizes and length must be more than 0.');
      const t = (name: string, a: number, b: number, sh: number, h: number): RawPiece => ({
        name, qty: 1, k: [a, b, Math.abs(sh), h].map((v) => v.toFixed(4)).join(),
        ...poly([[[0, 0], [a, 0]], e], [[[a, 0], [a / 2 + sh + b / 2, h]], s], [[[a / 2 + sh + b / 2, h], [a / 2 + sh - b / 2, h]], e], [[[a / 2 + sh - b / 2, h], [0, 0]], s]),
      });
      const P0 = [t('Top', W, W2, ox, Math.hypot(L, H2 / 2 + oy - H / 2)), t('Bottom', W, W2, ox, Math.hypot(L, H / 2 - H2 / 2 + oy)), t('Right side', H, H2, oy, Math.hypot(L, W2 / 2 + ox - W / 2)), t('Left side', H, H2, oy, Math.hypot(L, W / 2 - W2 / 2 + ox))];
      const P: RawPiece[] = [];
      for (const q of P0) {
        const m = P.find((z) => z.k === q.k);
        if (m) { m.qty++; m.name += ' / ' + q.name.toLowerCase(); } else P.push(q);
      }
      const c = (w: number, h: number, x: number, y: number, z: number): Pt3[] => [[x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], [x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z]];
      return {
        P,
        F: loft([c(W, H, 0, 0, 0), c(W2, H2, ox, oy, L)]),
        K: [['Sizes', W + '×' + H + '" to ' + W2 + '×' + H2 + '"'], ['Length', inch(L)], ['Offset', ox || oy ? inch(ox) + ' side, ' + inch(oy) + ' up' : 'Centred']],
        M: [[[0, 0, 0], W + '×' + H], [[ox, oy, L], W2 + '×' + H2]],
      };
    },
  },
  tap: {
    n: 'Round branch',
    f: [['D', 'Main diameter', 18, 1], ['d', 'Branch diameter', 12, 1], ['a', 'Angle, degrees', 90], ['L', 'Branch length', 6]],
    b({ D, d, a, L }, s, e) {
      need(D > 0 && d > 0 && d <= D, 'The branch cannot be bigger than the main.');
      need(a >= 30 && a <= 90, 'Use an angle from 30 to 90.');
      const R = D / 2, r = d / 2, B = rad(a), N = 72, I = [...Array(N + 1).keys()], C = Math.cos(B), S = Math.sin(B);
      const sf = (t: number) => (Math.sqrt(Math.max(0, R * R - (r * Math.sin(t)) ** 2)) - r * Math.cos(t) * C) / S, end = R / S + L;
      const ph = (i: number) => PI + (2 * PI * i) / N, len = I.map((i) => end - sf(ph(i)));
      need(L > 0 && Math.min(...len) > 0.25, 'Make the branch longer.');
      const w = PI * d, cut = I.map((i): Pt2 => [(w * i) / N, -len[i]]);
      const hole = I.slice(0, N).map((i): Pt2 => { const t = ph(i); return [sf(t) * C - r * Math.cos(t) * S, R * Math.asin(Math.max(-1, Math.min(1, (r * Math.sin(t)) / R)))]; });
      const x = (t: number): Pt3 => [sf(t) * C - r * Math.cos(t) * S, r * Math.sin(t), sf(t) * S + r * Math.cos(t) * C];
      const y = (t: number): Pt3 => [end * C - r * Math.cos(t) * S, r * Math.sin(t), end * S + r * Math.cos(t) * C];
      const h = D * 1.1, mm = (z: number) => ring(36, (t) => [z, R * Math.cos(t), R * Math.sin(t)]);
      if (polyArea(hole) && hole.reduce((q, p, i) => { const b = hole[(i + 1) % N]; return q + p[0] * b[1] - p[1] * b[0]; }, 0) < 0) hole.reverse();
      return {
        P: [
          { name: 'Branch', qty: 1, ...poly([cut, s], [[cut[N], [w, 0]], s], [[[w, 0], [0, 0]], e], [[[0, 0], cut[0]], s]) },
          { name: 'Hole in main (layout)', qty: 1, hole: 1, pts: hole, al: hole.map(() => 0) },
        ],
        F: [...loft([mm(-h), mm(-h / 2), mm(0), mm(h / 2), mm(h)]), ...loft([ring(36, x), ring(36, y)])],
        K: [['Main', inch(D) + ' dia.'], ['Branch', inch(d) + ' dia.'], ['Angle', a + '°'], ['Branch length on centre', inch(L)], ['Stretch-out', inch(w)], ['Hole', inch(Math.max(...hole.map((p) => p[0])) - Math.min(...hole.map((p) => p[0]))) + ' along, ' + inch(Math.max(...hole.map((p) => p[1])) * 2) + ' around']],
        S: ['Branch layout, from the seam', Array.from({ length: 13 }, (_, i): [string, string] => [inch((w * i) / 12) + ' along', inch(len[i * 6]) + ' long'])],
        M: [[[h, 0, 0], D + '" dia.'], [[end * C, 0, end * S], d + '" dia.']],
      };
    },
  },
  shoe: {
    n: 'Square branch',
    f: [['W', 'Width along main', 12, 1], ['H', 'Height', 12, 1], ['L', 'Length', 12], ['S', '45° shoe', 4]],
    b({ W, H, L, S }, s, e) {
      need(W > 0 && H > 0 && S >= 0 && L > S, 'Length must be more than the shoe.');
      const g: Pt2[] = S ? [[0, 0], [W + S, 0], [W, S], [W, L], [0, L]] : [[0, 0], [W, 0], [W, L], [0, L]];
      const n = g.length, fr = S * Math.SQRT2 + L - S, al = g.map((_, i) => (i === 0 || i === n - 2 ? e : s));
      const F: Pt3[][] = [g.map((p): Pt3 => [p[0], 0, p[1]]), g.map((p): Pt3 => [p[0], H, p[1]])];
      g.forEach((p, i) => { if (i && i !== n - 2) { const q = g[(i + 1) % n]; F.push([[p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], H, q[1]], [p[0], H, p[1]]]); } });
      const fp = rects(H, fr, s, e);
      if (S) fp.bends = [[[0, S * Math.SQRT2], [H, S * Math.SQRT2]]];
      return {
        P: [{ name: 'Cheek', qty: 2, pts: g, al }, { name: 'Front, with 45° bend', qty: 1, ...fp }, { name: 'Back', qty: 1, ...rects(H, L, s, e) }],
        F,
        K: [['Branch', W + '×' + H + '"'], ['Opening in main', inch(W + S) + ' × ' + inch(H)], ['Length', inch(L)], ['Shoe', inch(S) + ' at 45°, facing the air']],
        M: [[[W / 2, H / 2, L], W + '×' + H]],
      };
    },
  },
  pipe: {
    n: 'Round pipe',
    f: [['D', 'Diameter', 14, 1], ['L', 'Length', 60]],
    b({ D, L }, s, e) {
      need(D > 0 && L > 0, 'Sizes must be more than 0.');
      return {
        P: [{ name: 'Body', qty: 1, ...rects(PI * D, L, s, e) }],
        F: loft([0, 0.25, 0.5, 0.75, 1].map((z) => ring(36, (t) => [(D / 2) * Math.cos(t), (D / 2) * Math.sin(t), L * z]))),
        K: [['Diameter', inch(D)], ['Stretch-out', inch(PI * D)], ['Length', inch(L)]],
        M: [[[0, 0, L], D + '" dia.']],
      };
    },
  },
  box: {
    n: 'Square duct',
    f: [['W', 'Width', 20, 1], ['H', 'Height', 14, 1], ['L', 'Length', 60]],
    b({ W, H, L }, s, e) {
      need(W > 0 && H > 0 && L > 0, 'Sizes must be more than 0.');
      const c = (z: number): Pt3[] => [[W / 2, H / 2, z], [-W / 2, H / 2, z], [-W / 2, -H / 2, z], [W / 2, -H / 2, z]];
      return {
        P: [{ name: 'Wrapper', qty: 1, ...rects(2 * (W + H), L, s, e, [W, W + H, 2 * W + H]) }],
        F: loft([0, 0.25, 0.5, 0.75, 1].map((z) => c(L * z))),
        K: [['Size', W + '×' + H + '"'], ['Length', inch(L)], ['Stretch-out', inch(2 * (W + H))]],
        M: [[[0, 0, L], W + '×' + H]],
      };
    },
  },
};

export const basePar = (t: string): Params => Object.fromEntries(TY[t].f.map((q) => [q[0], q[2]]));

/** Standard fitting proportions. */
export function std(t: string, z: Params): Params {
  const o = { ...basePar(t), ...z };
  const big = (...v: number[]) => Math.min(60, Math.max(12, 2 * Math.ceil(Math.max(...v.map(Math.abs)))));
  if (t === 's2r') o.L = big(o.W - o.D, o.H - o.D);
  if (t === 'cone') o.L = big(o.A - o.B);
  if (t === 'rr') o.L = big(o.W - o.W2, o.H - o.H2);
  if (t === 'relb') o.R = 1.5 * o.D;
  if (t === 'belb') o.T = Math.round(o.W / 2);
  if (t === 'pipe' && z.L == null) o.L = 60;
  return o;
}

export function make(t: string, par: Params, allow: { seam: number; end: number }): Fitting {
  const r = TY[t].b({ ...basePar(t), ...par }, allow.seam, allow.end);
  const P = r.P.map((p): Piece => {
    const cut = grow(p.pts, p.al), x = cut.map((q) => q[0]), y = cut.map((q) => q[1]), mx = Math.min(...x), my = Math.min(...y);
    return { ...p, cut, x: mx, y: my, w: Math.max(...x) - mx, h: Math.max(...y) - my, bends: p.bends ?? [] };
  });
  need(P.every((p) => [p.w, p.h].every(isFinite)), 'These sizes do not make a workable pattern.');
  return { ...r, P, area: P.reduce((a, p) => a + (p.hole ? 0 : polyArea(p.cut) * p.qty), 0) };
}
