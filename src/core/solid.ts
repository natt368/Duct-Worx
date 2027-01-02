/* The job as 3D triangles. Feet; x and y as on the plan, z is height above the floor. */
import { heading, type Calc, type Edge, type XY } from './calc';
import { parseSize, type Size } from './sizing';
import type { Project } from './types';

export type V3 = [number, number, number];
export type Look = 'duct' | 'fit' | 'bad';
export interface Part {
  kind: 'duct' | 'fitting';
  /** duct id, or fitting name */
  id: string;
  look: Look;
  positions: number[];
  index: number[];
}
/** One cross-section along a run: centre, the across and up directions, and the duct size there. */
interface Station { p: V3; right: V3; up: V3; s: Size }

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const UP: V3 = [0, 0, 1];
const flatDir = (d: XY): V3 => [d.x, d.y, 0];
const PER_SIDE = 8;

/** 32 points round a section; rectangle corners land exactly. */
function ring(s: Size): [number, number][] {
  if (s.r) return Array.from({ length: 4 * PER_SIDE }, (_, i) => {
    const a = Math.PI / 4 + (i * Math.PI) / (2 * PER_SIDE);
    return [(Math.cos(a) * s.w) / 24, (Math.sin(a) * s.w) / 24];
  });
  const w = s.w / 24, h = s.h! / 24, c: [number, number][] = [[w, h], [-w, h], [-w, -h], [w, -h]];
  return c.flatMap((a, i) => {
    const b = c[(i + 1) % 4];
    return Array.from({ length: PER_SIDE }, (_, j): [number, number] => [a[0] + ((b[0] - a[0]) * j) / PER_SIDE, a[1] + ((b[1] - a[1]) * j) / PER_SIDE]);
  });
}

export function sweep(stations: Station[]): { positions: number[]; index: number[] } {
  const positions: number[] = [], index: number[] = [], n = 4 * PER_SIDE;
  for (const t of stations) for (const [a, b] of ring(t.s)) positions.push(...add(add(t.p, t.right, a), t.up, b));
  for (let i = 0; i < stations.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n);
      index.push(a, b, b + n, a, b + n, a + n);
    }
  return { positions, index };
}

const straight = (a: V3, b: V3, right: V3, up: V3, s: Size, s2 = s): Station[] => [{ p: a, right, up, s }, { p: b, right, up, s: s2 }];

/** Quarter turn of radius r: starts heading `from`, ends heading `to`, both unit and square to each other. */
function arc(start: V3, from: V3, to: V3, r: number, across: V3, s: Size): Station[] {
  const centre = add(start, to, r);
  return Array.from({ length: 9 }, (_, i) => {
    const a = (i * Math.PI) / 16;
    const heading = add([from[0] * Math.cos(a), from[1] * Math.cos(a), from[2] * Math.cos(a)], to, Math.sin(a));
    return { p: add(add(centre, to, -r * Math.cos(a)), from, r * Math.sin(a)), right: across, up: cross(across, heading), s };
  });
}

export function solids(p: Project, c: Calc): Part[] {
  const out: Part[] = [];
  const put = (kind: Part['kind'], id: string, look: Look, st: Station[]) => out.push({ kind, id, look, ...sweep(st) });
  const dirOf = (e: Edge): XY => heading(e.from, e.end);
  const sizes: Record<string, Size> = {};
  for (const e of c.E) sizes[e.s.w] ??= e.s;

  for (const e of c.E) {
    /* a sloping run: level across, and its up square to the slope */
    const d = dirOf(e), t = flatDir(d), right = cross(t, UP), rise = e.z1 - e.z, l3 = Math.hypot(e.len, rise) || 1;
    const t3: V3 = [(d.x * e.len) / l3, (d.y * e.len) / l3, rise / l3], UPs = rise ? cross(right, t3) : UP;
    const at = (ft: number): V3 => [e.from.x + d.x * ft, e.from.y + d.y * ft, e.z + (rise * ft) / (e.len || 1)];
    /* fittings are measured along the slope; the plan is measured flat */
    const k = e.len / l3, s0 = e.t0 * e.g * k, s1 = e.len - e.t1 * e.g * k;
    if (s1 - s0 > 0.01) put('duct', e.duct, !e.used || !e.q ? 'bad' : 'duct', straight(at(s0), at(s1), right, UPs, e.s));
    /* transitions and takeoffs carried on this run: from the upstream size to the downstream one */
    const upstream = (w: number): Size => {
      if (w === e.s.w) return e.s;
      const n = c.N[e.from.x + ',' + e.from.y], u = n?.inn?.s;
      return u && u.w === w ? u : (parseSize(p.items.find((i) => i.x === e.from.x && i.y === e.from.y)?.open ?? '') ?? sizes[w] ?? e.s);
    };
    for (const tr of e.tr) put('fitting', tr.f, 'fit', straight(at(tr.at * e.g * k), at((tr.at + tr.L) * e.g * k), right, UPs, upstream(tr.a), e.s));
    if (e.te) {
      const end = parseSize(p.items.find((i) => i.x === e.end.x && i.y === e.end.y)?.open ?? '') ?? e.s;
      put('fitting', e.te.f, 'fit', straight(at(e.len - e.te.L * e.g * k), at(e.len), right, UPs, e.s, end));
    }
  }
  /* an elbow drawn tighter than the room left for it (crowded, or a drop too short): fill from the elbow to the duct.
     `into` is the duct arriving at the joint, otherwise the one leaving it */
  const fill = (n: XY, side: XY, into: boolean, z: number, radius: number, s: Size) => {
    for (const e of c.E) {
      const end = into ? e.end : e.from, d = dirOf(e), reach = (into ? e.t1 : e.t0) * e.g;
      if (end.x !== n.x || end.y !== n.y || (into ? e.z1 : e.z) !== z || Math.hypot(d.x - side.x, d.y - side.y) > 0.02 || reach <= radius + 0.01) continue;
      const sign = into ? -1 : 1, at = (ft: number): V3 => [n.x + sign * side.x * ft, n.y + sign * side.y * ft, z];
      /* a branch or transition already fills part of the way */
      const upto = into ? reach : Math.min(reach, ...e.tr.map((q) => q.at * e.g));
      if (upto > radius + 0.01) put('duct', e.duct, 'duct', straight(at(radius), at(upto), cross(flatDir(d), UP), UP, s));
    }
  };
  /* the main carries on through every branch, and is closed off where the run ends */
  for (const q of c.stubs) {
    const t = flatDir(q.u), right = cross(t, UP), len = q.len * (q.next?.g ?? 1);
    const at = (ft: number): V3 => [q.n.x + q.u.x * ft, q.n.y + q.u.y * ft, q.z];
    if (len > 0.01) put('duct', q.duct, 'duct', straight(at(0), at(len), right, UP, q.s));
    if (q.cap) put('duct', q.duct, 'duct', straight(at(len), at(len), right, UP, q.s, { ...q.s, w: 0, ...(q.s.h && { h: 0 }) }));
  }
  /* each Y: the angled leg, then its elbow swinging round to the branch */
  for (const y of c.wyes) {
    const at = (q: XY): V3 => [q.x, q.y, y.z];
    const mouth = { x: y.from.x + y.lean.x * y.end, y: y.from.y + y.lean.y * y.end }, corner = { x: mouth.x + y.lean.x * y.turn, y: mouth.y + y.lean.y * y.turn };
    put('fitting', y.f, 'fit', straight(at(y.from), at(mouth), cross(flatDir(y.lean), UP), UP, y.s));
    if (y.turn) put('fitting', y.elbow, 'fit', Array.from({ length: 7 }, (_, i) => {
      const t = i / 6, mix = (a: number, b: number, c2: number) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c2;
      const h: V3 = [y.lean.x * (1 - t) + y.out.x * t, y.lean.y * (1 - t) + y.out.y * t, 0], len = Math.hypot(h[0], h[1]);
      return { p: [mix(mouth.x, corner.x, y.to.x), mix(mouth.y, corner.y, y.to.y), y.z] as V3, right: cross([h[0] / len, h[1] / len, 0], UP), up: UP, s: y.s };
    }));
  }
  for (const b of c.bends) {
    fill({ x: b.n.x, y: b.n.y }, b.inDir, true, b.z, b.r, b.s);
    fill({ x: b.n.x, y: b.n.y }, b.outDir, false, b.z, b.r, b.s);
    const from = flatDir(b.inDir), out2 = flatDir(b.outDir);
    const th = Math.acos(Math.min(1, Math.max(-1, b.inDir.x * b.outDir.x + b.inDir.y * b.outDir.y))), turns = Math.sign(cross(from, out2)[2]) || 1;
    /* b.r is how far the elbow reaches back along each duct */
    const to: V3 = [-from[1] * turns, from[0] * turns, 0], radius = b.r / Math.tan(th / 2);
    const start: V3 = [b.n.x - b.inDir.x * b.r, b.n.y - b.inDir.y * b.r, b.z];
    /* "across" is level and square to the heading all the way round the turn */
    const st = Array.from({ length: 9 }, (_, i) => {
      const a = (i * th) / 8;
      const way: V3 = [from[0] * Math.cos(a) + to[0] * Math.sin(a), from[1] * Math.cos(a) + to[1] * Math.sin(a), 0];
      const centre = add(start, to, radius);
      return { p: add(add(centre, to, -radius * Math.cos(a)), from, radius * Math.sin(a)), right: cross(way, UP), up: UP, s: b.s };
    });
    put('fitting', b.f, 'fit', st);
  }
  /* where a run starts or stops sloping: the elbow bends up or down, from one slope to the other */
  for (const b of c.tilts) {
    const n: V3 = [b.n.x, b.n.y, b.z], p0 = add(n, b.a, -b.r), p1 = add(n, b.b, b.r), right = cross(flatDir({ x: b.a[0], y: b.a[1] }), UP);
    const len = Math.hypot(right[0], right[1]) || 1, r: V3 = [right[0] / len, right[1] / len, 0];
    put('fitting', b.f, 'fit', Array.from({ length: 7 }, (_, i) => {
      const t = i / 6, mix = (j: number) => (1 - t) ** 2 * p0[j] + 2 * t * (1 - t) * n[j] + t * t * p1[j];
      const h: V3 = [b.a[0] * (1 - t) + b.b[0] * t, b.a[1] * (1 - t) + b.b[1] * t, b.a[2] * (1 - t) + b.b[2] * t], l = Math.hypot(...h);
      return { p: [mix(0), mix(1), mix(2)] as V3, right: r, up: cross(r, [h[0] / l, h[1] / l, h[2] / l]), s: b.s };
    }));
  }
  /* a fire damper: a sleeve a little bigger than the duct */
  for (const f of c.dampers) {
    const t = flatDir(f.u), right = cross(t, UP), big = { ...f.s, w: f.s.w + 2, ...(f.s.h && { h: f.s.h + 2 }) };
    const at = (ft: number): V3 => [f.n.x + f.u.x * ft, f.n.y + f.u.y * ft, f.z];
    put('fitting', f.f, f.ok ? 'fit' : 'bad', straight(at(-f.len / 2), at(f.len / 2), right, UP, big));
  }
  for (const v of c.risers) {
    const across = cross(flatDir(v.inDir), UP), sgn = Math.sign(v.z1 - v.z0) || -1, down: V3 = [0, 0, sgn];
    if (v.collar) {
      /* straight out of the bottom of the main: the collar, then the pipe to the outlet */
      const top: V3 = [v.x, v.y, v.collar.z], low: V3 = [v.x, v.y, v.collar.z + sgn * v.collar.len];
      const st = (p: V3): Station => ({ p, right: flatDir(v.inDir), up: across, s: v.s });
      put('fitting', v.collar.f, 'fit', [st(top), st(low)]);
      if (Math.abs(v.z1 - low[2]) > 0.01 && Math.sign(v.z1 - low[2]) === sgn) put('duct', v.duct, 'duct', [st(low), st([v.x, v.y, v.z1])]);
      continue;
    }
    if (v.wye) {
      /* the Y's branch leans down off the main, an elbow turns it straight down, and the pipe runs to the machine */
      const y = v.wye, ang = (y.a * Math.PI) / 180;
      const lean: V3 = [y.u.x * Math.cos(ang), y.u.y * Math.cos(ang), sgn * Math.sin(ang)];
      const st = (p: V3, h: V3): Station => ({ p, right: across, up: cross(across, h), s: v.s });
      const p0: V3 = [y.from.x, y.from.y, v.z0], mouth = add(p0, lean, y.end), corner = add(mouth, lean, y.turn), bend = add(corner, down, y.turn);
      put('fitting', y.f, 'fit', [st(p0, lean), st(mouth, lean)]);
      if (y.elbow && y.turn) put('fitting', y.elbow, 'fit', Array.from({ length: 7 }, (_, i) => {
        const t = i / 6, mix = (k: number) => (1 - t) ** 2 * mouth[k] + 2 * t * (1 - t) * corner[k] + t * t * bend[k];
        const h: V3 = [lean[0] * (1 - t) + down[0] * t, lean[1] * (1 - t) + down[1] * t, lean[2] * (1 - t) + down[2] * t], l = Math.hypot(...h);
        return st([mix(0), mix(1), mix(2)], [h[0] / l, h[1] / l, h[2] / l]);
      }));
      if (Math.sign(v.z1 - bend[2]) === sgn && Math.abs(v.z1 - bend[2]) > 0.01) put('duct', v.duct, 'duct', [st(bend, down), st([v.x, v.y, v.z1], down)]);
      continue;
    }
    const h = v.z1 - v.z0, up: V3 = [0, 0, Math.sign(h)], rc = Math.min(v.rc, Math.abs(h) / (v.outDir ? 2 : 1));
    const inT = flatDir(v.inDir), inAcross = cross(inT, UP);
    const low = arc([v.x - v.inDir.x * rc, v.y - v.inDir.y * rc, v.z0], inT, up, rc, inAcross, v.s);
    put('fitting', v.label, 'fit', low);
    fill(v, v.inDir, true, v.z0, rc, v.s);
    if (v.outDir) fill(v, v.outDir, false, v.z1, rc, v.s);
    const bottom = low[low.length - 1];
    if (v.outDir) {
      const outT = flatDir(v.outDir), outAcross = cross(outT, UP);
      const high = arc([v.x, v.y, v.z1 - up[2] * rc], up, outT, rc, outAcross, v.s);
      put('duct', v.duct, 'duct', [bottom, high[0]]);
      put('fitting', v.label, 'fit', high);
    } else if (!v.boot) put('duct', v.duct, 'duct', [bottom, { ...bottom, p: [v.x, v.y, v.z1] }]);
  }
  return out;
}
