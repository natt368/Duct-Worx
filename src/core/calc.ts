/* Airflow, ported from prototype.html: split ducts at every joint, walk out from the unit, add up the outlets. */
import { coneLength, std } from './fittings';
import { LOSS, dustSize, friction, parseSize, round as roundSize, sizeFor, velocityPressure, type Size } from './sizing';
import { toFace, type Duct, type Heading, type Item, type Params, type Project } from './types';

export interface XY { x: number; y: number }
export interface Edge {
  a: XY; b: XY; di: number; duct: string; len: number; q: number;
  flows: number[]; used?: 1; to?: Node; s: Size; v: number; from: XY; end: XY; t0: number; t1: number;
  tr: { at: number; L: number; a: number; b: number; f: string }[];
  te?: { L: number; a: number; b: number; f: string };
  /** on the unit's other connection */
  second?: true;
  g: number; tight: boolean; net: number; poly: XY[]; mid: XY;
  /** duct centre height, ft, and pressure lost in any riser at its start */
  z: number; loss: number;
  /** loss coefficient of the turn or branch at its start, in velocity pressures */
  kt?: number;
  /** the first section of the straight pipe this one carries on, with nothing cut between them */
  pipe?: Edge;
}
export interface Node extends XY {
  es: Edge[]; own: number; kids: Edge[]; root?: 1; out?: 1; hit?: 1; inn?: Edge; par?: Node; sum: number; dp: number;
  /** air of each machine or outlet at or past this joint */
  flows: number[];
  /** on a run not yet joined to a unit: it still gets its fittings, but no air, caps or unit connection */
  loose?: 1;
}
export interface PlanFitting { type: string; label: string; z: Params; par: Params; qty: number }
/** A vertical piece: between two duct heights, or a drop to an outlet. */
export interface Riser {
  x: number; y: number; z0: number; z1: number; s: Size; duct: string; label: string;
  /** heading arriving at the bottom/top elbow, and leaving the second one (none for a drop) */
  inDir: XY; outDir?: XY; rc: number; net: number; tight: boolean;
  /** for one at a unit: the unit's middle, and how far out from it the riser stands */
  node?: XY; off?: number;
  /** a drop off a main that carries on, straight out of the bottom (or top) of the main: the collar from z, len ft long */
  collar?: { f: string; z: number; len: number };
  /**
   * a dust drop off a main that carries on: a Y leaves the main at `from` leaning `a`° down (along `u`) for `end` ft,
   * then an elbow of `turn` ft each way turns it straight down over the machine
   */
  wye?: { f: string; elbow?: string; from: XY; u: XY; a: number; end: number; turn: number };
}
/** A level elbow, for drawing in 3D. */
export interface Bend { n: XY; inDir: XY; outDir: XY; r: number; s: Size; z: number; f: string; duct: string }
/** The piece of main at a branch or an end cap: from the joint to where the next fitting starts. */
export interface Stub { n: XY; u: XY; len: number; s: Size; z: number; duct: string; cap: boolean; next?: Edge }
/** A Y branch: it leaves the main at `from` along `lean`, then a 45° elbow squares it up along `out`. Feet. */
export interface Wye { at: XY; from: XY; lean: XY; end: number; turn: number; out: XY; to: XY; s: Size; z: number; f: string; elbow: string; duct: string }
export interface Calc {
  wyes: Wye[];
  /** pieces of main that lie under a straight tap, or short of a Y: real duct that no section's length holds */
  extra: { s: Size; len: number; duct: string }[];
  /** round branches counted as straight taps although Y branches are asked for */
  plainTees: string[];
  /** angled branches that only have a square (90°) pattern */
  skewed: string[];
  /** small bends in a main at a branch, which get no elbow */
  kinks: { duct: string; deg: number }[];
  stubs: Stub[];
  risers: Riser[];
  bends: Bend[];
  E: Edge[];
  N: Record<string, Node>;
  /** fittings that are not drawn as patterns, counted by name */
  counts: Record<string, number>;
  F: Record<string, PlanFitting>;
  shapes: { f?: string; p: XY[] }[];
  loop: boolean;
  worst: number;
}

type Line = Pick<Duct, 'x1' | 'y1' | 'x2' | 'y2'>;
export const slanted = (d: Line): boolean => d.x1 !== d.x2 && d.y1 !== d.y2;
/** The closest point of a duct's centre line to p. */
export function nearestOn(p: XY, d: Line): XY {
  const dx = d.x2 - d.x1, dy = d.y2 - d.y1, t = Math.min(1, Math.max(0, ((p.x - d.x1) * dx + (p.y - d.y1) * dy) / (dx * dx + dy * dy || 1)));
  return { x: d.x1 + dx * t, y: d.y1 + dy * t };
}
/** Square ducts are exact; a slanted one passes between grid points, so allow a hair (1/8"). */
export const onDuct = (p: XY, d: Line): boolean => {
  const q = nearestOn(p, d);
  return Math.hypot(q.x - p.x, q.y - p.y) <= (slanted(d) ? 0.01 : 1e-9);
};
/** A step of length 1 from a toward b. */
export const heading = (a: XY, b: XY): XY => {
  const x = b.x - a.x, y = b.y - a.y, n = Math.hypot(x, y) || 1;
  return { x: x / n, y: y / n };
};
/** How far round b is from a, in whole degrees, 0 to 180. */
export const angleBetween = (a: XY, b: XY): number => Math.round((Math.acos(Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y))) * 180) / Math.PI);
/** A kink this small is taken up in the joint: nobody forms a 3° elbow. */
export const STRAIGHT = 5;
const same = (a: XY, b: XY) => Math.abs(a.x - b.x) < 0.02 && Math.abs(a.y - b.y) < 0.02;
export const key = (p: XY): string => p.x + ',' + p.y;
export const ductEnds = (d: Pick<Duct, 'x1' | 'y1' | 'x2' | 'y2'>): [XY, XY] => [{ x: d.x1, y: d.y1 }, { x: d.x2, y: d.y2 }];

/** The size typed for an outlet, in feet as it sits on the plan: w is left to right, d is top to bottom. */
export function faceOf(i: { open?: string }): { w: number; d: number; round: boolean } | null {
  const s = i.open ? parseSize(i.open) : null;
  return s && { w: s.w / 12, d: (s.h ?? s.w) / 12, round: !!s.r };
}

/** The heading that blows the other way. A roof fan has none. */
export function reversed(p: Project, i: Item): Heading | null {
  const w = blows(p, i);
  if (!w.x && !w.y) return null;
  return Math.abs(w.x) >= Math.abs(w.y) ? (w.x > 0 ? 'left' : 'right') : w.y > 0 ? 'up' : 'down';
}

/** Which way a unit or fan blows, as a step on the plan. 0, 0 means straight out through the roof. */
export function blows(p: Project, i: Item): XY {
  const way = i.dir;
  if (way) return { x: way === 'right' ? 1 : way === 'left' ? -1 : 0, y: way === 'down' ? 1 : way === 'up' ? -1 : 0 };
  if (i.type === 'unit') {
    /* along the duct that leaves it; a dust collector pulls the other way */
    const flip = p.settings.system === 'dust' ? -1 : 1;
    for (const d of p.ducts) {
      if (d.second) continue;
      const [a, b] = ductEnds(d), far = a.x === i.x && a.y === i.y ? b : b.x === i.x && b.y === i.y ? a : null;
      if (far) { const h = heading(i, far); return { x: flip * h.x || 0, y: flip * h.y || 0 }; }
    }
    return { x: flip, y: 0 };
  }
  /* a fan throws air out through the nearest wall */
  const gaps = [p.settings.length - i.x, p.settings.width - i.y, i.x, i.y], k = gaps.indexOf(Math.min(...gaps));
  return { x: [1, 0, -1, 0][k], y: [0, 1, 0, -1][k] };
}

/**
 * A unit has two connections. Each side is worked out on its own, because no air passes from one duct run to the other
 * except through the unit: the usual one (outlets or machines) and the second (a collector's discharge, a makeup unit's
 * intake), where all of the unit's air goes to the open end.
 */
export function calc(p: Project): Calc {
  const units = p.items.filter((i) => i.type === 'unit');
  const atUnit = (z: XY) => units.some((u) => key(u) === key(z));
  const second = p.ducts.filter((d) => d.second);
  if (!second.length || !second.some((d) => ductEnds(d).some(atUnit))) return one(p, false);
  const a = one({ ...p, ducts: p.ducts.filter((d) => !d.second) }, false);
  const touch = (x: Duct, y: Duct) => ductEnds(x).some((z) => onDuct(z, y)) || ductEnds(y).some((z) => onDuct(z, x));
  const fed: Item[] = [], open: { z: XY; cfm: number }[] = [], size: Record<string, string | undefined> = {}, done = new Set<Duct>();
  for (const first of second) {
    if (done.has(first)) continue;
    const run = [first];
    done.add(first);
    for (const d of run) for (const o of second) if (!done.has(o) && touch(d, o)) { done.add(o); run.push(o); }
    const here = units.filter((u) => run.some((d) => ductEnds(d).some((z) => key(z) === key(u))));
    if (!here.length) continue;
    const ends = run.flatMap(ductEnds).filter((z) => !atUnit(z) && run.filter((d) => onDuct(z, d)).length === 1);
    const air = here.reduce((s, u) => s + u.cfm, 0) / (ends.length || 1), out = here.find((u) => u.out && parseSize(u.out))?.out;
    fed.push(...here.filter((u) => !fed.includes(u)));
    open.push(...ends.map((z) => ({ z, cfm: air })));
    for (const d of run) size[d.id] = out;
  }
  const b = one({
    ...p,
    settings: { ...p.settings, running: 1e6 },
    ducts: second.map((d) => ({ ...d, size: d.size ?? size[d.id] })),
    items: [
      ...fed.map((u) => ({ ...u, open: u.out })),
      ...open.map((o, i) => ({ id: 'open' + i, type: 'out' as const, x: o.z.x, y: o.z.y, cfm: o.cfm, name: '' })),
    ],
  }, true);
  b.E.forEach((e) => (e.second = true));
  const F = { ...a.F };
  for (const [name, f] of Object.entries(b.F)) F[name] = F[name] ? { ...F[name], qty: F[name].qty + f.qty } : f;
  const counts = { ...a.counts };
  for (const [name, n] of Object.entries(b.counts)) counts[name] = (counts[name] ?? 0) + n;
  const join = <T>(x: T[], y: T[]) => [...x, ...y];
  return {
    E: join(a.E, b.E), N: { ...b.N, ...a.N }, F, counts, shapes: join(a.shapes, b.shapes), loop: a.loop || b.loop, worst: a.worst + b.worst,
    risers: join(a.risers, b.risers), bends: join(a.bends, b.bends), stubs: join(a.stubs, b.stubs), wyes: join(a.wyes, b.wyes),
    extra: join(a.extra, b.extra), plainTees: join(a.plainTees, b.plainTees), skewed: join(a.skewed, b.skewed), kinks: join(a.kinks, b.kinks),
  };
}

function one(p: Project, second: boolean): Calc {
  const set = p.settings;
  const pts: XY[] = [...p.ducts.flatMap(ductEnds), ...p.items.filter((i) => i.type !== 'fan')];
  const N: Record<string, Node> = {}, E: Edge[] = [], seen: Record<string, 1> = {};
  const node = (z: XY): Node => (N[key(z)] ??= { x: z.x, y: z.y, es: [], own: 0, kids: [], sum: 0, dp: 0, flows: [] });

  p.ducts.forEach((d, di) => {
    const u: Record<string, XY> = {};
    pts.filter((q) => onDuct(q, d)).forEach((q) => (u[key(q)] = { x: q.x, y: q.y }));
    const along = (q: XY) => (q.x - d.x1) * (d.x2 - d.x1) + (q.y - d.y1) * (d.y2 - d.y1), up = d.x1 < d.x2 || (d.x1 === d.x2 && d.y1 < d.y2) ? 1 : -1;
    const l = Object.values(u).sort((a, b) => up * (along(a) - along(b)));
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], k = key(a) + '|' + key(b);
      if (seen[k]) continue;
      seen[k] = 1;
      const e = { a, b, di, duct: d.id, len: Math.hypot(a.x - b.x, a.y - b.y), q: 0, z: d.z ?? set.ductElevation, loss: 0, flows: [] as number[] } as Edge;
      E.push(e);
      for (const z of [a, b]) node(z).es.push(e);
    }
  });
  for (const i of p.items)
    if (i.type !== 'fan') {
      const n = node(i);
      if (i.type === 'unit') n.root = 1;
      else { n.own += i.cfm; n.out = 1; n.flows.push(i.cfm); }
    }

  const dust = set.system === 'dust';
  const Q = Object.values(N).filter((n) => n.root);
  Q.forEach((n) => (n.hit = 1));
  let loop = false;
  const other = (e: Edge, n: Node) => N[key(e.a) === key(n) ? key(e.b) : key(e.a)];
  const walk = (from: number) => {
    for (let i = from; i < Q.length; i++)
      for (const e of Q[i].es) {
        if (e === Q[i].inn) continue;
        const m = other(e, Q[i]);
        if (m.hit) { if (!e.used) loop = true; continue; }
        m.hit = 1; m.inn = e; m.par = Q[i]; if (!Q[i].loose) e.used = 1; else m.loose = 1; e.to = m; Q[i].kids.push(e); Q.push(m);
      }
  };
  walk(0);
  /*
   * A run that reaches no unit still has corners and branches to make. Walk it from whichever of its ends gives the
   * gentlest turns at its branches, which is the way the air would most likely run.
   */
  const harsh = (start: Node) => {
    const seen = new Set([start]), stack: [Node, Edge | undefined][] = [[start, undefined]];
    let cost = 0;
    while (stack.length) {
      const [n, came] = stack.pop()!, on = n.es.filter((e) => e !== came);
      if (came && on.length > 1) {
        const from = heading(other(came, n), n), turns = on.map((e) => angleBetween(from, heading(n, other(e, n)))).sort((a, b) => a - b);
        cost += turns.reduce((a, t) => a + t, 0);
      }
      for (const e of on) { const m = other(e, n); if (!seen.has(m)) { seen.add(m); stack.push([m, e]); } }
    }
    return cost;
  };
  for (const n of Object.values(N)) {
    if (n.hit || !n.es.length) continue;
    const island = new Set([n]);
    for (const m of island) for (const e of m.es) island.add(other(e, m));
    /* never from a machine or outlet if it can be helped, then from the end nearest a unit */
    const ends = [...island].filter((m) => m.es.length === 1), free = ends.filter((m) => !m.out);
    const from = free.length ? free : [...island].filter((m) => !m.out);
    const reach = (m: Node) => Math.min(...p.items.filter((i) => i.type === 'unit').map((u) => Math.hypot(u.x - m.x, u.y - m.y)), 1e6);
    const root = (from.length ? from : [n]).map((m) => [reach(m), harsh(m), m] as const).sort((a, b) => a[1] - b[1] || a[0] - b[0])[0][2];
    root.hit = 1; root.loose = 1;
    Q.push(root);
    walk(Q.length - 1);
  }
  for (let i = Q.length - 1; i >= 0; i--) {
    const n = Q[i];
    n.flows.push(...n.kids.flatMap((e) => e.flows));
    /* with blast gates, a dust main only ever carries the machines that are running: allow for the biggest ones */
    n.sum = dust ? [...n.flows].sort((a, b) => b - a).slice(0, set.running ?? 1).reduce((s, q) => s + q, 0) : n.own + n.kids.reduce((s, e) => s + e.q, 0);
    if (n.inn) { n.inn.q = n.sum; n.inn.flows = n.flows; }
  }
  /* a dust branch to one machine matches that machine's port; anything else is sized to keep chips moving */
  const dustFor = (q: number, flows: number[], port?: Size): Size =>
    flows.length === 1 && port?.r ? port : dustSize(q, flows.length > 1 ? set.minMain ?? 3500 : set.minBranch ?? 4000);
  const portPast = (n: Node | undefined): Size | undefined => {
    if (!n) return;
    for (const i of p.items) if (i.type === 'out' && i.open && key(i) === key(n)) return parseSize(i.open) ?? undefined;
    return n.kids.length === 1 ? portPast(n.kids[0].to) : undefined;
  };
  for (const e of E) {
    const o = p.ducts[e.di];
    e.s = (o.size && parseSize(o.size)) || (dust && !second && e.q ? dustFor(e.q, e.flows, portPast(e.to)) : sizeFor(e.q, o.shape ? { ...set, shape: o.shape } : set));
    e.v = e.q / e.s.area;
  }

  const counts: Record<string, number> = {}, F: Record<string, PlanFitting> = {}, shapes: Calc['shapes'] = [];
  const add = (t: string) => (counts[t] = (counts[t] || 0) + 1);
  let worst = 0;
  const drops: { n: Node; drop: number }[] = [];

  /* fittings: every joint becomes real pieces, and their lengths come off the straight duct */
  /* `free` fittings let the sizes set by hand in Fittings win over the ones from the plan */
  const put = (type: string, z: Params, label: string, free = false) => {
    const own = p.fittingOverrides[label];
    const q = (F[label] ??= { type, label, z, par: free ? { ...std(type, { ...z, ...own }), ...z, ...own } : { ...std(type, z), ...own, ...z }, qty: 0 });
    q.qty++;
    return q;
  };
  const trans = (a: Size, b: Size) =>
    a.t === b.t ? null
      : a.r && b.r ? put('cone', { A: a.w, B: b.w }, `Round reducer, ${a.t} to ${b.t}`)
        : !a.r && !b.r ? put('rr', { W: a.w, H: a.h!, W2: b.w, H2: b.h! }, `Square transition, ${a.t} to ${b.t}`)
          : a.r ? put('s2r', { W: b.w, H: b.h!, D: a.w }, `Round to square, ${a.t} to ${b.t}`)
            : put('s2r', { W: a.w, H: a.h!, D: b.w }, `Square to round, ${a.t} to ${b.t}`);
  const cap = (s: Size) => (s.r ? put('rcap', { D: s.w }, `Round end cap, ${s.t}`) : put('bcap', { W: s.w, H: s.h! }, `Square end cap, ${s.t}`));
  const dir = (e: Edge): XY => heading(e.from, e.end);
  const bend = (a: Edge, b: Edge) => angleBetween(dir(a), dir(b));
  const skewed: string[] = [], kinks: Calc['kinks'] = [];
  const open: Record<string, Size> = {};
  for (const i of p.items)
    if (i.open && i.type !== 'fan') { const o = parseSize(i.open); if (o) open[key(i)] = o; }
  for (const e of E) {
    const fwd = !e.to || key(e.to) === key(e.b);
    e.from = fwd ? e.a : e.b; e.end = fwd ? e.b : e.a; e.t0 = e.t1 = 0; e.tr = [];
  }
  const quad = (o: XY, u: XY, s0: number, s1: number, w0: number, w1: number): XY[] =>
    ([[s0, w0], [s1, w1], [s1, -w1], [s0, -w0]] as const).map(([s, w]) => ({ x: o.x + u.x * s - (u.y * w) / 24, y: o.y + u.y * s + (u.x * w) / 24 }));
  const start = (k: Edge, a: Size, at: number) => {
    const t = trans(a, k.s);
    k.t0 = at;
    if (t) { const L = t.par.L / 12; k.tr.push({ at, L, a: a.w, b: k.s.w, f: t.label }); k.t0 += L; }
  };
  const later: { n: Node; e: Edge; c: Edge; rc: number; f: string }[] = [];

  const risers: Riser[] = [], bends: Bend[] = [], stubs: Stub[] = [], wyes: Wye[] = [];
  const extra: Calc['extra'] = [], plainTees: string[] = [];
  /* item heights by joint: only items with their own height make a drop or riser */
  const itemZ: Record<string, number> = {};
  for (const i of p.items) if (i.type !== 'fan' && i.z !== undefined) itemZ[key(i)] = i.z;
  const differs = (a: number, b: number) => Math.abs(a - b) > 0.01;
  /* vertical run plus its elbows; the elbows come off the vertical length */
  const vertical = (at: Node, z0: number, z1: number, s: Size, cfm: number, duct: string, inDir: XY, outDir: XY | undefined): Riser => {
    const elbows = outDir ? 2 : 1;
    let q!: PlanFitting;
    for (let i = 0; i < elbows; i++)
      q = s.r ? put('relb', { D: s.w }, `Round elbow, ${s.t}`) : put('belb', { W: s.h!, H: s.w }, `Square elbow (up or down), ${s.t}`);
    const rc = (s.r ? q.par.R : q.par.T + s.h! / 2) / 12, h = Math.abs(z1 - z0);
    const r: Riser = { x: at.x, y: at.y, z0, z1, s, duct, label: q.label, inDir, outDir, rc, net: Math.max(0, h - elbows * rc), tight: h < elbows * rc - 0.01 };
    risers.push(r);
    return r;
  };
  const lossIn = (r: Riser, cfm: number) =>
    (friction(cfm, r.s.de) * Math.abs(r.z1 - r.z0)) / 100 + (r.outDir ? 2 : 1) * LOSS.elbow * velocityPressure(cfm / r.s.area);
  /* room the riser elbows need on the level ducts, applied after the takeoffs are placed */
  const climbs: { c?: Edge; e?: Edge; rc: number }[] = [];

  for (const n of Q) {
    const e = n.inn, k = n.kids;
    if (!e) {
      n.dp = 0;
      if (n.loose) continue;
      /* two or more runs on one opening of the unit need an adapter with a port for each, sized to its duct */
      const mouth = open[key(n)];
      if (k.length > 1) {
        const name = dust ? (second ? 'Collector outlet splitter' : 'Collector inlet adapter') : second ? 'Unit intake plenum' : 'Unit supply plenum';
        add(`${name}, ${mouth ? mouth.t + ' to ' : ''}${k.map((c) => c.s.t).sort().join(' + ')}`);
      }
      const box = p.items.find((i) => i.type === 'unit' && key(i) === key(n));
      for (const c of k) {
        /* the duct starts at whichever side of the housing it leaves by */
        const face = box ? toFace(box, dir(c)) : 2.5;
        if (k.length > 1) c.t0 = face;
        else if (mouth && mouth.t !== c.s.t) start(c, mouth, face);
        else { c.t0 = face; add('Unit connection, ' + c.s.t); }
        const z = itemZ[key(n)];
        if (z !== undefined && differs(z, c.z)) {
          /* the opening's own size goes up or down; the change to the duct size comes after, on the level run */
          const r = vertical(n, z, c.z, k.length === 1 && mouth ? mouth : c.s, c.q, c.duct, dir(c), dir(c)), u = dir(c);
          /* out of the side, an elbow up or down, the riser, and an elbow back level: two elbow radii of level run */
          /* a riser too short for its elbows (warned about) has them drawn squeezed, so the run allows for that */
          const rr = Math.min(r.rc, Math.abs(c.z - z) / 2);
          r.node = { x: n.x, y: n.y }; r.off = face + rr;
          r.x = n.x + u.x * r.off; r.y = n.y + u.y * r.off;
          c.loss = lossIn(r, c.q);
          climbs.push({ c, rc: 2 * rr });
        }
      }
      continue;
    }
    const par = n.par!;
    const turn = par.inn && bend(par.inn, e) > STRAIGHT && !differs(par.inn.z, e.z), u = dir(e);
    e.kt = turn ? (par.kids.length > 1 ? LOSS.branch : LOSS.elbow) : 0;
    n.dp = par.dp + e.loss + (e.len * friction(e.q, e.s.de)) / 100 + e.kt * velocityPressure(e.v);
    let drop = 0, fall: Riser | undefined, placed = false;
    const dz = n.out ? itemZ[key(n)] : undefined;
    if (dz !== undefined && differs(dz, e.z)) {
      const own = !k.length ? e.s : dust ? dustFor(n.own, [n.own]) : sizeFor(n.own, set);
      /* the main carries on level and straight past the drop: the drop leaves the bottom of it with no elbow */
      const level = (c: Edge) => !differs(c.z, e.z) && bend(e, c) <= (k.length === 1 ? STRAIGHT : 15);
      const on = k.find(level), h = Math.abs(dz - e.z), sgn = Math.sign(dz - e.z) || -1;
      /* down to the machine's port or the register: the change of size goes at the bottom */
      const o = open[key(n)], t = k.length ? o && trans(own, o) : undefined, red = t ? t.par.L / 12 : 0;
      if (on && dust && set.branch === 'wye' && k.length === 1 && e.s.r && own.r) {
        /* dust: a Y with its branch leaning down at 45°, a 45° elbow straight down, the pipe, then the gate */
        const sz = (x: number) => x + '"';
        const q = put('wye', { A: e.s.w, B: e.s.w, d: own.w, a: 45 }, `Y branch, ${sz(own.w)} branch on ${e.s.t}`, true);
        const { A, d, a, L, M } = q.par, ang = (a * Math.PI) / 180, turnBy = 90 - Math.round(a);
        const elbow = turnBy > STRAIGHT ? put('relb', { D: d, a: turnBy }, `${turnBy}° round elbow, ${sz(d)}`) : null;
        const turn = elbow ? (elbow.par.R / 12) * Math.tan((turnBy * Math.PI) / 360) : 0;
        const end = A / 24 / Math.sin(ang) + L / 12, leg = end + turn, back = leg * Math.cos(ang);
        /* the Y body on the main, measured from the drop along the main */
        const centre = -back + A / 24 / Math.tan(ang), b0 = centre - M / 24, b1 = centre + M / 24;
        const before = Math.max(0, -b0), m = Math.max(0, b1);
        /* main between the body and the drop is real duct that no section holds */
        if (b1 < 0) extra.push({ s: e.s, len: -b1, duct: e.duct });
        if (b0 > 0) extra.push({ s: e.s, len: b0, duct: e.duct });
        e.t1 = before;
        if (before) stubs.push({ n: { x: n.x, y: n.y }, u: { x: -u.x, y: -u.y }, len: before, s: e.s, z: e.z, duct: e.duct, cap: false, next: e });
        if (m) stubs.push({ n: { x: n.x, y: n.y }, u, len: m, s: e.s, z: e.z, duct: e.duct, cap: false, next: on });
        start(on, e.s, m);
        const from = { x: n.x - u.x * back, y: n.y - u.y * back }, used = leg * Math.sin(ang) + turn + red, size = d === own.w ? own : roundSize(d);
        const r: Riser = {
          x: n.x, y: n.y, z0: e.z, z1: dz, s: size, duct: e.duct, label: elbow?.label ?? q.label, inDir: u, rc: turn,
          net: Math.max(0, h - used), tight: h < used - 0.01, wye: { f: q.label, elbow: elbow?.label, from, u, a, end, turn },
        };
        risers.push(r);
        drop = (friction(n.own, size.de) * h) / 100 + (LOSS.branch + (elbow ? LOSS.elbow : 0)) * velocityPressure(n.own / size.area);
        shapes.push({ f: q.label, p: quad(n, u, -before, m, e.s.w, e.s.w) });
        shapes.push({ f: q.label, p: quad(from, u, 0, end * Math.cos(ang), d, d) });
        if (elbow) shapes.push({ f: elbow.label, p: quad(from, u, end * Math.cos(ang), back, d, d) });
        placed = true;
      } else if (on) {
        /* makeup air (or a dust main with plain taps): a collar in the bottom of the main, then the pipe straight down */
        const wall = (e.s.r ? e.s.w : e.s.h!) / 24, name = `${sgn < 0 ? 'Bottom' : 'Top'} collar on the main, ${own.t} on ${e.s.t}`;
        const q = e.s.r && own.r ? put('tap', { D: e.s.w, d: own.w, a: 90 }, name)
          : !e.s.r && own.r ? put('pipe', { D: own.w, L: 6 }, name)
            : e.s.r ? put('tapx', { D: e.s.w, W: own.w, H: own.h! }, name)
              : put('shoe', { W: own.w, H: own.h! }, name);
        const len = q.par.L / 12, used = wall + len + red;
        const r: Riser = {
          x: n.x, y: n.y, z0: e.z, z1: dz, s: own, duct: e.duct, label: q.label, inDir: u, rc: 0,
          net: Math.max(0, h - used), tight: h < used - 0.01, collar: { f: q.label, z: e.z + sgn * wall, len },
        };
        risers.push(r);
        drop = (friction(n.own, own.de) * h) / 100 + LOSS.branch * velocityPressure(n.own / own.area);
        shapes.push({ f: q.label, p: quad(n, u, -own.w / 24, own.w / 24, own.h ?? own.w, own.h ?? own.w) });
      } else {
        const r = vertical(n, e.z, dz, own, n.own, e.duct, u, undefined);
        drop = lossIn(r, n.own);
        if (!k.length) { fall = r; climbs.push({ e, rc: r.rc }); }
        else {
          /* the main turns or steps at the drop: no standard piece for that */
          add(`Take-off for a drop, ${own.t} (lay out on site)`);
          if (t) r.net = Math.max(0, r.net - red);
        }
      }
    }
    if (n.out && !n.loose) { worst = Math.max(worst, n.dp + drop); drops.push({ n, drop }); }
    if (placed) continue;
    if (n.out && !n.loose && !dust && k.some((c) => bend(e, c) <= 15 && !differs(c.z, e.z)) && !(dz !== undefined && differs(dz, e.z))) add(`Outlet opening in the side of the duct, ${(open[key(n)] ?? sizeFor(n.own, set)).t} (cut on site)`);
    /* ducts leaving at another height climb or fall here */
    for (const c of k)
      if (differs(c.z, e.z)) {
        /* one duct on: the riser stays the size coming in, and any change of size comes after its top elbow */
        const r = vertical(n, e.z, c.z, k.length === 1 ? e.s : c.s, c.q, c.duct, u, dir(c));
        c.loss = lossIn(r, c.q);
        climbs.push({ c, e: k.length === 1 ? e : undefined, rc: r.rc });
      }
    if (!k.length) {
      if (!n.out && !n.loose) { cap(e.s); stubs.push({ n: { x: n.x, y: n.y }, u, len: 0, s: e.s, z: e.z, duct: e.duct, cap: true }); }
      else if (n.out) {
        const o = open[key(n)], t = o && trans(e.s, o);
        /* on a drop the transition goes at the bottom of it, not on the level run above */
        if (t && fall) fall.net = Math.max(0, fall.net - t.par.L / 12);
        else if (t) { e.t1 = t.par.L / 12; e.te = { L: e.t1, a: e.s.w, b: o.w, f: t.label }; }
      }
      continue;
    }
    if (k.length === 1 && differs(k[0].z, e.z)) { start(k[0], e.s, 0); continue; }
    if (k.length === 1 && bend(e, k[0]) > STRAIGHT) {
      const c = k[0], deg = bend(e, c), lead = deg === 90 ? '' : `${deg}° `;
      const named = (kind: string) => (lead ? `${lead}${kind.toLowerCase()} elbow` : `${kind} elbow`);
      const q = e.s.r ? put('relb', { D: e.s.w, a: deg }, `${named('Round')}, ${e.s.t}`) : put('belb', { W: e.s.w, H: e.s.h!, a: deg }, `${named('Square')}, ${e.s.t}`);
      /* how far the elbow reaches back along each duct from the corner */
      const rc = ((e.s.r ? q.par.R : q.par.T + e.s.w / 2) / 12) * Math.tan((Math.min(deg, 175) * Math.PI) / 360);
      e.t1 = rc;
      start(c, e.s, rc);
      later.push({ n, e, c, rc, f: q.label });
      continue;
    }
    /* the straightest way on is the main, even if it kinks a little here */
    const on = k.length > 1 ? [...k].sort((a, b) => bend(e, a) - bend(e, b))[0] : k[0];
    const st = on && bend(e, on) <= 15 ? on : undefined, br = k.filter((c) => c !== st);
    if (st && bend(e, st) > STRAIGHT) kinks.push({ duct: st.duct, deg: bend(e, st) });
    const isY = (c: Edge) => set.branch === 'wye' && !!e.s.r && !!c.s.r && !differs(c.z, e.z) && bend(e, c) < 170 && bend(e, c) > 10;
    const tees = br.filter((c) => !isY(c)), ys = br.filter(isY);
    /* a saddle leaning back is the same pattern turned round; one flatter than 30° has no pattern and says so */
    const lateral = (c: Edge) => Math.min(bend(e, c), 180 - bend(e, c));
    const slope = (c: Edge) => Math.sin((Math.max(10, lateral(c)) * Math.PI) / 180);
    /* how far down the main the hole reaches: a leaning branch moves its hole along */
    const hole = (c: Edge) => Math.max(0, c.s.w / 24 / slope(c) + ((e.s.w / 24) * Math.cos((bend(e, c) * Math.PI) / 180)) / slope(c));
    let m = tees.length ? Math.max(...tees.map(hole)) + 0.25 : 0, before = 0, redLen = 0;
    /* where the first Y body starts, past the joint */
    let first: number | undefined;
    let after: number | undefined;
    if (set.branch === 'wye') plainTees.push(...tees.filter((c) => e.s.r && c.s.r && differs(c.z, e.z)).map((c) => c.duct));
    ys.forEach((c, i) => {
      /* the first Y also takes the step down to the next size of main */
      const step = i === 0 && st && st.s.r && !differs(st.z, e.z) ? st.s.w : e.s.w;
      const sz = (x: number) => x + '"';
      const v = dir(c), deg = bend(e, c);
      /* a branch drawn close to 45° is just the Y, set to that angle; any other needs an elbow after it */
      const a0 = Math.abs(deg - 45) <= 8 ? deg : 45;
      /* Ys cut at different angles are different patterns, so the name says which */
      const kind = a0 === 45 ? 'Y branch' : `${a0}° Y branch`;
      const q = put('wye', { A: e.s.w, B: step, d: c.s.w, a: a0 },
        step === e.s.w ? `${kind}, ${sz(c.s.w)} branch on ${e.s.t}` : `${kind}, ${e.s.t} out × ${sz(step)} in × ${sz(c.s.w)} branch`, true);
      const { A, B, d, a, L, M } = q.par, ang = (a * Math.PI) / 180, turnBy = Math.abs(deg - a), th = (deg * Math.PI) / 180;
      const elbow = turnBy > STRAIGHT ? put('relb', { D: d, a: turnBy }, `${turnBy}° round elbow, ${sz(d)}`) : null;
      const turn = elbow ? (elbow.par.R / 12) * Math.tan((turnBy * Math.PI) / 360) : 0;
      const end = A / 24 / Math.sin(ang) + L / 12, leg = end + turn;
      /* `reach` is how far along the branch line the corner sits; `back` how far before the joint the Y leaves the main */
      const reach = elbow ? (leg * Math.sin(ang)) / Math.sin(th) : leg;
      const back = elbow ? leg * Math.cos(ang) - reach * Math.cos(th) : 0, side = reach + turn;
      const centre = -back + A / 24 / Math.tan(ang);
      before = Math.max(before, M / 24 - centre);
      after = Math.max(after ?? -1e9, M / 24 + centre);
      first = Math.min(first ?? 1e9, centre - M / 24);
      if (Math.abs(A - B) > 1e-6 && st && !redLen) redLen = coneLength(A, B) / 12;
      const cross = Math.sign(u.x * v.y - u.y * v.x) || 1, w = { x: -u.y * cross, y: u.x * cross };
      const lean = elbow ? { x: u.x * Math.cos(ang) + w.x * Math.sin(ang), y: u.y * Math.cos(ang) + w.y * Math.sin(ang) } : v;
      const from = { x: n.x - u.x * back, y: n.y - u.y * back }, to = { x: n.x + v.x * side, y: n.y + v.y * side };
      const size = { ...c.s, w: d };
      wyes.push({ at: { x: n.x, y: n.y }, from, lean, end, turn, out: v, to, s: size, z: e.z, f: q.label, elbow: elbow?.label ?? q.label, duct: c.duct });
      const corner = { x: from.x + lean.x * leg, y: from.y + lean.y * leg };
      shapes.push({ f: q.label, p: quad(from, lean, 0, end, d, d) });
      if (elbow) {
        shapes.push({ f: elbow.label, p: quad(from, lean, end, leg, d, d) });
        shapes.push({ f: elbow.label, p: quad(corner, v, 0, turn, d, d) });
      }
      c.t0 = side;
    });
    before = Math.max(0, before);
    /* a Y body that ends before the joint leaves a short length of main that still has to be made */
    /* past the Y's inlet the duct is already the smaller size */
    if (after !== undefined && after < 0 && !tees.length) extra.push({ s: redLen && st ? st.s : e.s, len: -after, duct: e.duct });
    /* and a body that starts past the joint leaves main between the joint and itself */
    if (first !== undefined && first > 0 && !tees.length) extra.push({ s: e.s, len: first, duct: e.duct });
    m = Math.max(m, after ?? 0, 0);
    /* the main under a straight tap is real duct */
    if (!ys.length && m) extra.push({ s: e.s, len: m, duct: e.duct });
    if (before) { e.t1 = before; stubs.push({ n: { x: n.x, y: n.y }, u: { x: -u.x, y: -u.y }, len: before, s: e.s, z: e.z, duct: e.duct, cap: false, next: e }); }
    if (st && redLen) {
      const q = wyes[wyes.length - ys.length];
      shapes.push({ f: q.f, p: quad(n, u, m, m + redLen, e.s.w, st.s.w) });
      st.t0 = m + redLen;
      st.tr.push({ at: m, L: redLen, a: e.s.w, b: st.s.w, f: q.f });
    } else if (st) {
      start(st, e.s, m);
      /* the main carries on through a saddle or an outlet: the same pipe, not a new one */
      if (!ys.length && st.s.t === e.s.t && !differs(st.z, e.z) && !st.tr.length) st.pipe = e.pipe ?? e;
    }
    else cap(e.s);
    if (m || before) shapes.push({ p: quad(n, u, -before, m, e.s.w, e.s.w) });
    if (m || !st) stubs.push({ n: { x: n.x, y: n.y }, u, len: m, s: e.s, z: e.z, duct: e.duct, cap: !st, ...(st && { next: st }) });
    for (const c of tees) {
      const h = e.s.w / 24;
      let q: PlanFitting | null = null;
      const deg = Math.max(1, lateral(c)), round = e.s.r && c.s.r;
      if (round) q = put('tap', { D: e.s.w, d: c.s.w, a: deg }, `${deg === 90 ? 'Round' : `${deg}° round`} branch, ${c.s.t} on ${e.s.t}`);
      else if (!e.s.r && !c.s.r) q = put('shoe', { W: c.s.w, H: c.s.h! }, `Square branch, ${c.s.t}`);
      else if (c.s.r) q = put('pipe', { D: c.s.w, L: 6 }, `Round collar on square duct, ${c.s.t}`);
      else q = put('tapx', { D: e.s.w, W: c.s.w, H: c.s.h!, L: 6 }, `Square branch on round main, ${c.s.t} on ${e.s.t}`);
      /* only the round saddle has an angled pattern */
      if (!round && Math.abs(bend(e, c) - 90) > 2) skewed.push(c.duct);
      const L = q ? q.par.L / 12 : 0, wall = round ? h / slope(c) : h;
      c.t0 = wall + L;
      if (q) c.tr.push({ at: wall, L, a: c.s.w, b: c.s.w, f: q.label });
    }
  }

  /*
   * With dust, each section is sized for the machines that can run at once past it, but the pressure a machine sees
   * is its own air (and the others running with it) along its own path, not the biggest machine's air on every section.
   */
  if (dust) {
    worst = 0;
    for (const { n: m, drop } of drops) {
      let dp = drop, at: Node | undefined = m;
      while (at?.inn) {
        const e = at.inn, others = [...e.flows], i = others.indexOf(m.own);
        if (i >= 0) others.splice(i, 1);
        const q = Math.min(e.q, m.own + others.sort((a, b) => b - a).slice(0, Math.max(0, (set.running ?? 1) - 1)).reduce((a, b) => a + b, 0));
        const share = e.q ? (q / e.q) ** 2 : 0;
        dp += e.loss * share + (e.len * friction(q, e.s.de)) / 100 + (e.kt ?? 0) * velocityPressure(q / e.s.area);
        at = at.par;
      }
      worst = Math.max(worst, dp);
    }
  }

  /* a blast gate at every machine */
  if (dust && !second) for (const i of p.items) {
    const n = i.type === 'out' ? N[key(i)] : undefined;
    if (n?.hit && n.inn) add(`Blast gate, ${(portPast(n) ?? n.inn.s).t}`);
  }
  for (const { c, e, rc } of climbs) {
    if (c) { c.t0 += rc; c.tr.forEach((t) => (t.at += rc)); }
    if (e && !e.te) e.t1 = Math.max(e.t1, rc);
  }
  for (const e of E) {
    const u = dir(e), sum = e.t0 + e.t1, g = Math.min(1, (e.len * 0.98) / (sum || 1));
    e.g = g; e.tight = sum > e.len + 0.01; e.net = Math.max(0, e.len - sum);
    const w = e.s.w;
    e.poly = quad(e.from, u, e.t0 * g, e.len - e.t1 * g, w, w);
    const m = (e.t0 * g + e.len - e.t1 * g) / 2;
    e.mid = { x: e.from.x + u.x * m, y: e.from.y + u.y * m };
    for (const t of e.tr) shapes.push({ f: t.f, p: quad(e.from, u, t.at * g, (t.at + t.L) * g, t.a, t.b) });
    if (e.te) shapes.push({ f: e.te.f, p: quad(e.from, u, e.len - e.te.L * g, e.len, e.te.a, e.te.b) });
  }
  /* a drop or riser seen from above: its elbow covers the run from where the duct stops to past the turn */
  for (const r of risers)
    for (const e of E) {
      /* a collar or a Y has its own outline */
      if (r.collar || r.wye) break;
      const at = r.node ?? r, into = !r.node && e.end.x === at.x && e.end.y === at.y && e.z === r.z0;
      if (!into && !(r.outDir && e.from.x === at.x && e.from.y === at.y && e.z === r.z1)) continue;
      const d = dir(e), side = into ? r.inDir : r.outDir!;
      if (!same(d, side)) continue;
      /* a branch or transition already fills the rest of the way */
      const reach = into ? e.t1 * e.g : Math.min(e.t0 * e.g, ...e.tr.map((t) => t.at * e.g));
      /* at a unit the elbow starts at the side of the box */
      shapes.push({ f: r.label, p: quad(at, into ? { x: -d.x, y: -d.y } : d, r.node ? r.off! - Math.min(r.rc, Math.abs(r.z1 - r.z0) / 2) : -r.s.w / 24, reach, r.s.w, r.s.w) });
    }
  for (const { n, e, c, rc, f } of later) {
    const u = dir(e), v = dir(c), r1 = rc * Math.min(e.g, c.g), w = e.s.w / 24;
    const th = Math.acos(Math.min(1, Math.max(-1, u.x * v.x + u.y * v.y))), cross = Math.sign(u.x * v.y - u.y * v.x) || 1;
    /* q points from the incoming duct toward the inside of the turn */
    const q = { x: -u.y * cross, y: u.x * cross }, mid = r1 / Math.tan(th / 2);
    const o = { x: n.x - u.x * r1 + q.x * mid, y: n.y - u.y * r1 + q.y * mid };
    const arc = (r: number, b?: 1) => Array.from({ length: 11 }, (_, i) => {
      const t = ((b ? 10 - i : i) * th) / 10;
      return { x: o.x + r * (u.x * Math.sin(t) - q.x * Math.cos(t)), y: o.y + r * (u.y * Math.sin(t) - q.y * Math.cos(t)) };
    });
    if (r1 < rc - 1e-6)
      for (const [q, d] of [[n, { x: -u.x, y: -u.y }], [n, v]] as const) shapes.push({ f, p: quad(q, d, 0, r1, e.s.w, e.s.w) });
    shapes.push({ f, p: [...arc(mid + w), ...arc(Math.max(0, mid - w), 1)] });
    bends.push({ n: { x: n.x, y: n.y }, inDir: u, outDir: v, r: r1, s: e.s, z: e.z, f, duct: e.duct });
  }
  /* only what is joined to a unit counts as connected */
  for (const n of Object.values(N)) if (n.loose) delete n.hit;
  return { E, N, counts, F, shapes, loop, worst, risers, bends, stubs, wyes, extra, plainTees, skewed, kinks };
}
