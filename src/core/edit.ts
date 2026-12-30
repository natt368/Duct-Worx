/* Changes to the plan: snapping, drawing, and stretching connected duct when something moves. */
import { calc, ductEnds, heading, key, nearestOn, onDuct, slanted, type XY } from './calc';
import { newId, type Duct, type ItemType, type Project } from './types';

export type Kind = 'room' | 'duct' | 'item' | 'opening';
export interface Ref { kind: Kind; id: string }

/** Keep every coordinate on a 1/16 inch grid so joints match exactly. */
export const quant = (v: number): number => Math.round(v * 192) / 192;
export const snapValue = (v: number, snapIn: number): number => quant(snapIn > 0 ? Math.round((v * 12) / snapIn) * (snapIn / 12) : v);
/** The grid steps on offer, in inches. */
export const SNAPS = [0, 0.25, 0.5, 1, 3, 6, 12, 24];
export const inBuilding = (p: Project, v: XY): XY => ({
  x: Math.min(p.settings.length, Math.max(0, snapValue(v.x, p.settings.snap))),
  y: Math.min(p.settings.width, Math.max(0, snapValue(v.y, p.settings.snap))),
});

/** Fans and makeup units often sit outside the walls, on a pad or hung on a wall, so they snap without being held inside it. */
export const anywhere = (p: Project, v: XY): XY => ({ x: snapValue(v.x, p.settings.snap), y: snapValue(v.y, p.settings.snap) });
/** The box that holds the building and everything placed around it, for fitting a drawing to the page. */
export function extent(p: Project): { x0: number; y0: number; x1: number; y1: number } {
  const xs = [0, p.settings.length, ...p.items.map((i) => i.x)], ys = [0, p.settings.width, ...p.items.map((i) => i.y)];
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Snap to a unit or outlet, then to a duct, then to the grid. `reach` is the finger/mouse radius in feet. */
export function snapPoint(p: Project, v: XY, reach: number, items = true, skip: string[] = []): XY {
  if (items) {
    let best: XY | undefined, bd = 1e9;
    for (const i of p.items)
      if (i.type !== 'fan') {
        const d = Math.max(Math.abs(i.x - v.x), Math.abs(i.y - v.y));
        if (d < Math.max(i.type === 'unit' ? 2.5 : 1, reach) && d < bd) { best = i; bd = d; }
      }
    if (best) return { x: best.x, y: best.y };
  }
  const q = inBuilding(p, v);
  /* a duct end close by wins: stopping a few inches short of it would leave a stub with a false cap or branch */
  let end: XY | undefined, ed = Math.max(0.5, reach);
  for (const d of p.ducts)
    if (!skip.includes(d.id))
      for (const z of ductEnds(d)) {
        const far = Math.hypot(z.x - v.x, z.y - v.y);
        if (far <= ed) { end = z; ed = far; }
      }
  if (end) return { x: end.x, y: end.y };
  let b = q, bd = Math.max(0.5, reach);
  for (const d of p.ducts) {
    if (skip.includes(d.id)) continue;
    /* grid point first, then onto the duct: a slanted duct is met square on */
    const at = nearestOn(slanted(d) ? v : q, d), c = { x: quant(at.x), y: quant(at.y) };
    const z = Math.hypot(c.x - v.x, c.y - v.y);
    if (z < bd) { bd = z; b = c; }
  }
  return b;
}

type Seg = Pick<Duct, 'x1' | 'y1' | 'x2' | 'y2'>;
const seg = (a: XY, b: XY): Seg => ({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });

/** A new run a few degrees off straight or off 45° is meant to be exact, unless it was aimed at an outlet, unit or duct. */
export function straighten(p: Project, a: XY, to: XY, tol: number): XY {
  if (p.items.some((i) => i.type !== 'fan' && i.x === to.x && i.y === to.y) || p.ducts.some((d) => onDuct(to, d))) return to;
  const dx = Math.abs(to.x - a.x), dy = Math.abs(to.y - a.y);
  if (dy && dy <= tol && dx > tol) return { x: to.x, y: a.y };
  if (dx && dx <= tol && dy > tol) return { x: a.x, y: to.y };
  if (dx > tol && dy > tol && dx !== dy && Math.abs(dx - dy) <= tol) {
    const n = quant((dx + dy) / 2);
    return { x: quant(a.x + Math.sign(to.x - a.x) * n), y: quant(a.y + Math.sign(to.y - a.y) * n) };
  }
  return to;
}

/**
 * The duct a drag from a to b makes: one straight run at whatever angle.
 * With Y branches, a run from a main to a machine leaves the main at 45°, so the Y is the only fitting.
 */
export function newRun(p: Project, a: XY, b: XY): Seg[] {
  if (key(a) === key(b)) return [];
  if (p.settings.branch !== 'wye') return [seg(a, b)];
  const machine = (z: XY) => p.items.some((i) => i.type === 'out' && key(i) === key(z));
  const main = (z: XY) => p.ducts.find((d) => onDuct(z, d) && !ductEnds(d).some((e) => key(e) === key(z)));
  const [from, to] = machine(b) && main(a) ? [a, b] : machine(a) && main(b) ? [b, a] : [null, null];
  if (!from || !to) return [seg(a, b)];
  const d = main(from)!;
  /* which way the air runs on that main: away from the collector */
  const e = calc(p).E.find((x) => x.used && x.duct === d.id);
  if (!e) return [seg(a, b)];
  const u = heading(e.from, e.end), along = (to.x - d.x1) * u.x + (to.y - d.y1) * u.y, off = Math.abs((to.x - d.x1) * u.y - (to.y - d.y1) * u.x);
  const at = { x: quant(d.x1 + u.x * (along - off)), y: quant(d.y1 + u.y * (along - off)) };
  return off > 0.5 && onDuct(at, d) && !ductEnds(d).some((z) => Math.hypot(z.x - at.x, z.y - at.y) < 0.5) ? [seg(at, to)] : [seg(a, b)];
}

/** An item of the same kind already at this spot, which a second one would hide under. */
export const itemAt = (p: Project, type: ItemType, at: XY, tol: number) => p.items.find((i) => i.type === type && Math.hypot(i.x - at.x, i.y - at.y) <= tol);

/** Straight run from a to b, with one elbow if it has to turn. */
export function route(p: Project, a: XY, b: XY, axis?: 'x' | 'y'): Seg[] {
  const v = p.ducts.find((d) => onDuct(a, d));
  const ax = axis ?? (v ? (v.x1 === v.x2 ? 'x' : 'y') : Math.abs(a.x - b.x) >= Math.abs(a.y - b.y) ? 'x' : 'y');
  if (a.x === b.x || a.y === b.y) return key(a) === key(b) ? [] : [seg(a, b)];
  const c = ax === 'x' ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
  return [seg(a, c), seg(c, b)];
}

/**
 * Join two ducts with the shortest run between them, with one elbow if it has to turn.
 * One end of the new run is always an end of one of the two ducts.
 */
export function connect(p: Project, firstId: string, secondId: string): { p: Project } | { why: string } {
  const a = p.ducts.find((d) => d.id === firstId), b = p.ducts.find((d) => d.id === secondId);
  if (!a || !b || a === b) return { why: 'Tap a different duct to join it to.' };
  const touch = (x: Duct, y: Duct) => ductEnds(x).some((z) => onDuct(z, y)) || ductEnds(y).some((z) => onDuct(z, x));
  const joined = new Set([a.id]);
  for (let n = 0; n !== joined.size; ) {
    n = joined.size;
    for (const d of p.ducts) if (p.ducts.some((j) => joined.has(j.id) && touch(j, d))) joined.add(d.id);
  }
  if (joined.has(b.id)) return { why: 'Those two are already connected.' };

  /* crossing without a joint: cut the first one there, which makes the joint */
  const den = (a.x2 - a.x1) * (b.y2 - b.y1) - (a.y2 - a.y1) * (b.x2 - b.x1);
  const t = den ? ((b.x1 - a.x1) * (b.y2 - b.y1) - (b.y1 - a.y1) * (b.x2 - b.x1)) / den : -1;
  const x = { x: quant(a.x1 + (a.x2 - a.x1) * t), y: quant(a.y1 + (a.y2 - a.y1) * t) };
  if (den && onDuct(x, a) && onDuct(x, b)) {
    const rest = { ...a, id: newId(), x1: x.x, y1: x.y };
    return { p: { ...p, ducts: [...p.ducts.map((d) => (d.id === a.id ? { ...d, x2: x.x, y2: x.y } : d)), rest] } };
  }

  const nearest = (z: XY, d: Duct): XY => { const n = nearestOn(z, d); return { x: quant(n.x), y: quant(n.y) }; };
  const pairs: [XY, XY][] = [
    ...ductEnds(a).flatMap((z) => ductEnds(b).map((w): [XY, XY] => [z, w])),
    ...ductEnds(a).map((z): [XY, XY] => [z, nearest(z, b)]),
    ...ductEnds(b).map((z): [XY, XY] => [nearest(z, a), z]),
  ];
  const far = ([z, w]: [XY, XY]) => Math.abs(z.x - w.x) + Math.abs(z.y - w.y);
  /* ties go to the earlier pair, so end to end wins over making a branch */
  const [from, to] = pairs.reduce((m, q) => (far(q) < far(m) ? q : m));
  /* a piece that would only run back along either duct is left out */
  const segs = (slanted(a) || slanted(b) ? [seg(from, to)] : route(p, from, to, a.x1 === a.x2 ? 'y' : 'x'))
    .filter((s) => ![a, b].some((d) => onDuct({ x: s.x1, y: s.y1 }, d) && onDuct({ x: s.x2, y: s.y2 }, d)));
  return { p: addDucts(p, segs) };
}

/** A run of an exact typed length from `a`, straight toward the pointer. */
export function exactEnd(a: XY, toward: XY, len: number): XY {
  const h = heading(a, toward), u = h.x || h.y ? h : { x: 1, y: 0 };
  return { x: quant(a.x + u.x * len), y: quant(a.y + u.y * len) };
}

/** New runs take the height of the duct they start from. */
export const addDucts = (p: Project, segs: Seg[]): Project => {
  const from = segs.length ? p.ducts.find((d) => onDuct({ x: segs[0].x1, y: segs[0].y1 }, d)) : undefined;
  const z = from?.z;
  return { ...p, ducts: [...p.ducts, ...segs.map((s) => ({ id: newId(), ...s, ...(z !== undefined && { z }) }))] };
};

/** Nearest wall or room edge within reach, or the value itself. */
function toEdge(v: number, edges: number[], reach: number): number {
  let best = v, bd = reach;
  for (const e of edges) if (Math.abs(e - v) <= bd) { best = e; bd = Math.abs(e - v); }
  return best;
}
const xEdges = (p: Project, skip: string) => [0, p.settings.length, ...p.rooms.filter((r) => r.id !== skip).flatMap((r) => [r.x, r.x + r.w])];
const yEdges = (p: Project, skip: string) => [0, p.settings.width, ...p.rooms.filter((r) => r.id !== skip).flatMap((r) => [r.y, r.y + r.h])];

/** Drag one corner of a room (0 top left, 1 top right, 2 bottom right, 3 bottom left). */
export function resizeRoom(from: Project, id: string, corner: number, to: XY, reach: number): Project {
  const p = structuredClone(from), r = p.rooms.find((x) => x.id === id);
  if (!r) return p;
  const q = inBuilding(p, to), x = toEdge(q.x, xEdges(p, id), reach), y = toEdge(q.y, yEdges(p, id), reach);
  const ox = corner === 0 || corner === 3 ? r.x + r.w : r.x, oy = corner < 2 ? r.y + r.h : r.y;
  if (Math.abs(x - ox) >= 1) { r.x = Math.min(x, ox); r.w = quant(Math.abs(x - ox)); }
  if (Math.abs(y - oy) >= 1) { r.y = Math.min(y, oy); r.h = quant(Math.abs(y - oy)); }
  return p;
}

export const DEFAULT_CFM: Record<ItemType, number> = { unit: 4000, out: 500, fan: 1500 };

const dropEmpty = (p: Project, keep?: string): Project => ({ ...p, ducts: p.ducts.filter((d) => d.id === keep || d.x1 !== d.x2 || d.y1 !== d.y2) });

/** Move the selected thing by dx,dy feet from where it was, stretching anything joined to it. */
export function move(from: Project, ref: Ref, dx: number, dy: number, reach: number): Project {
  const p = structuredClone(from), s = p.settings;
  dx = snapValue(dx, s.snap);
  dy = snapValue(dy, s.snap);
  const clamp = (v: number, max: number) => quant(Math.min(Math.max(0, max), Math.max(0, v)));
  if (ref.kind === 'room') {
    const o = p.rooms.find((r) => r.id === ref.id);
    if (o) {
      const x = clamp(snapValue(o.x + dx, s.snap), s.length - o.w), y = clamp(snapValue(o.y + dy, s.snap), s.width - o.h);
      /* either side of the room catches on a wall or another room */
      const catchSide = (v: number, size: number, edges: number[]) => {
        const a = toEdge(v, edges, reach), b = toEdge(v + size, edges, reach) - size;
        return a !== v && (b === v || Math.abs(a - v) <= Math.abs(b - v)) ? a : b;
      };
      o.x = clamp(catchSide(x, o.w, xEdges(p, o.id)), s.length - o.w);
      o.y = clamp(catchSide(y, o.h, yEdges(p, o.id)), s.width - o.h);
    }
    return p;
  }
  if (ref.kind === 'opening') {
    const o = p.openings.find((r) => r.id === ref.id);
    if (o) Object.assign(o, onWall(p, { x: o.x + dx, y: o.y + dy }));
    return p;
  }
  if (ref.kind === 'item') {
    const o = p.items.find((i) => i.id === ref.id);
    if (!o) return p;
    const old = { x: o.x, y: o.y };
    const joined = o.type === 'fan' ? [] : p.ducts.filter((d) => ductEnds(d).some((z) => key(z) === key(old)));
    const raw = { x: o.x + dx, y: o.y + dy };
    const q = o.type !== 'out' ? anywhere(p, raw) : !joined.length ? snapPoint(p, raw, reach, false) : inBuilding(p, raw);
    /* a wobble of a few inches while dragging must not put a tiny jog and two elbows in the run */
    for (const d of joined) {
      const z = ductEnds(d), far = key(z[0]) === key(old) ? z[1] : z[0];
      if (slanted(d)) continue;
      const c = d.x1 === d.x2 ? 'x' : 'y';
      if (Math.abs(q[c] - far[c]) <= reach) q[c] = far[c];
    }
    const extra: Duct[] = [];
    for (const d of joined) {
      const z = ductEnds(d), far = key(z[0]) === key(old) ? z[1] : z[0];
      const r = slanted(d) ? [seg(far, q)] : route(p, far, q, d.x1 === d.x2 ? 'y' : 'x');
      if (r.length) Object.assign(d, r[0]);
      else Object.assign(d, seg(q, q));
      if (r[1]) extra.push({ ...d, ...r[1], id: newId() });
    }
    p.ducts.push(...extra);
    o.x = q.x;
    o.y = q.y;
    return dropEmpty(p);
  }
  const o = p.ducts.find((d) => d.id === ref.id);
  if (!o) return p;
  /* a slanted duct moves as it is, taking with it whatever is on it */
  if (slanted(o)) {
    const was = { ...o }, shift = (z: XY): XY => ({ x: quant(z.x + dx), y: quant(z.y + dy) });
    for (const i of p.items) if (i.type !== 'fan' && onDuct(i, was)) Object.assign(i, shift(i));
    for (const d of p.ducts) {
      ductEnds(d).forEach((z, k) => { if (d === o || onDuct(z, was)) { const n = shift(z); d[`x${k ? 2 : 1}`] = n.x; d[`y${k ? 2 : 1}`] = n.y; } });
    }
    return dropEmpty(p, ref.id);
  }
  /* slide a whole straight run sideways and stretch the ducts that meet it */
  const v = o.x1 === o.x2, c = v ? 'x' : 'y';
  const run = new Set([o.id]);
  const touch = (a: Duct, b: Duct) => ductEnds(a).some((z) => onDuct(z, b)) || ductEnds(b).some((z) => onDuct(z, a));
  let n = 0;
  while (n !== run.size) {
    n = run.size;
    for (const d of p.ducts)
      if (!slanted(d) && (d.x1 === d.x2) === v && d[`${c}1`] === o[`${c}1`] && p.ducts.some((j) => run.has(j.id) && touch(j, d))) run.add(d.id);
  }
  const lim = v ? s.length : s.width, was = o[`${c}1`];
  /* a run that is already outside, to reach a unit on its pad, stays free to be out there */
  const by = v ? dx : dy, g = by ? quant(Math.min(Math.max(lim, was), Math.max(Math.min(0, was), snapValue(was + by, s.snap)))) - was : 0;
  const G = p.ducts.filter((d) => run.has(d.id)).map((d) => ({ ...d }));
  for (const i of p.items) if (i.type !== 'fan' && G.some((d) => onDuct(i, d))) i[c] = quant(i[c] + g);
  for (const d of p.ducts) {
    if (run.has(d.id)) { d[`${c}1`] = quant(d[`${c}1`] + g); d[`${c}2`] = quant(d[`${c}2`] + g); }
    else if (slanted(d) || (d.x1 === d.x2) !== v) ductEnds(d).forEach((z, k) => { if (G.some((q) => onDuct(z, q))) d[`${c}${k ? 2 : 1}`] = quant(d[`${c}${k ? 2 : 1}`] + g); });
  }
  return dropEmpty(p, ref.id);
}

/** Drag one end of a duct along its own line. */
export function dragEnd(from: Project, ductId: string, end: 0 | 1, to: XY, reach: number): Project {
  const p = structuredClone(from), d = p.ducts.find((x) => x.id === ductId);
  if (!d) return p;
  const q = snapPoint(p, to, reach, true, [ductId]), v = d.x1 === d.x2, c = v ? 'y' : 'x';
  const n = `${c}${end ? 2 : 1}` as const, m = `${c}${end ? 1 : 2}` as const;
  if (slanted(d)) {
    /* stretched along its own line, so the angle holds */
    const [a, b] = ductEnds(d), still = end ? a : b, was = end ? b : a, u = heading(still, was);
    const len = (q.x - still.x) * u.x + (q.y - still.y) * u.y;
    if (len > 0.5) { d[`x${end ? 2 : 1}`] = quant(still.x + u.x * len); d[`y${end ? 2 : 1}`] = quant(still.y + u.y * len); }
    return p;
  }
  if (q[c] !== d[m]) d[n] = q[c];
  return p;
}

/** Nearest point on an outside wall, for doors and other wall openings. */
export function onWall(p: Project, v: XY): { x: number; y: number; vertical: boolean } {
  const { length: L, width: W } = p.settings, q = inBuilding(p, v);
  const d = [q.x, L - q.x, q.y, W - q.y], i = d.indexOf(Math.min(...d));
  return i < 2 ? { x: i ? L : 0, y: q.y, vertical: true } : { x: q.x, y: i === 3 ? W : 0, vertical: false };
}

export function remove(p: Project, ref: Ref): Project {
  const k = ({ room: 'rooms', duct: 'ducts', item: 'items', opening: 'openings' } as const)[ref.kind];
  return { ...p, [k]: (p[k] as { id: string }[]).filter((x) => x.id !== ref.id) };
}

export function splitAir(p: Project): Project {
  const u = p.items.filter((i) => i.type === 'unit').reduce((a, i) => a + i.cfm, 0), l = p.items.filter((i) => i.type === 'out');
  if (!u || !l.length) return p;
  const b = Math.floor(u / l.length);
  let n = 0;
  return { ...p, items: p.items.map((i) => (i.type === 'out' ? { ...i, cfm: b + (n++ < u - b * l.length ? 1 : 0) } : i)) };
}
