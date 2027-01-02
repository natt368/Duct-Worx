/* Changes to the plan: snapping, drawing, and stretching connected duct when something moves. */
import { calc, ductEnds, heading, key, nearestOn, onDuct, slanted, type XY } from './calc';
import { newId, type Duct, type ItemType, type Project, OPENINGS, housing, type OpeningKind } from './types';

/** `extra` is a fitting made in Fittings and put on the plan */
export type Kind = 'room' | 'duct' | 'item' | 'opening' | 'extra';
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
  const xs = [0, p.settings.length, ...p.items.map((i) => i.x), ...p.ducts.flatMap((d) => [d.x1, d.x2])], ys = [0, p.settings.width, ...p.items.map((i) => i.y), ...p.ducts.flatMap((d) => [d.y1, d.y2])];
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Duct goes where it is put, inside the walls or out: nothing pulls it onto a wall. */
export const ductSpot = (p: Project, v: XY): XY => anywhere(p, v);

/** Snap to a unit or outlet, then to a duct, then to the grid. `reach` is the finger/mouse radius in feet. */
export function snapPoint(p: Project, v: XY, reach: number, items = true, skip: string[] = []): XY {
  if (items) {
    let best: XY | undefined, bd = 1e9;
    for (const i of p.items)
      {
        const d = Math.max(Math.abs(i.x - v.x), Math.abs(i.y - v.y));
        /* a duct can run to a fan as well as to a unit: its grilles are then worked out back to the fan */
        const half = i.type === 'unit' || i.type === 'fan' ? housing(i) : null;
        const inside = half ? Math.abs(i.x - v.x) <= half.w / 2 && Math.abs(i.y - v.y) <= half.d / 2 : d < Math.max(1, reach);
        if ((inside || d < reach) && d < bd) { best = i; bd = d; }
      }
    if (best) return { x: best.x, y: best.y };
  }
  const q = items ? ductSpot(p, v) : inBuilding(p, v);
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
  if (p.items.some((i) => i.x === to.x && i.y === to.y) || p.ducts.some((d) => onDuct(to, d))) return to;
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
  /* each section of the main has its own direction, away from the collector, which may sit partway along it */
  for (const e of calc(p).E) {
    if (!e.used || e.duct !== d.id || !e.s.r) continue;
    const u = heading(e.from, e.end), along = (to.x - d.x1) * u.x + (to.y - d.y1) * u.y, off = Math.abs((to.x - d.x1) * u.y - (to.y - d.y1) * u.x);
    const at = { x: quant(d.x1 + u.x * (along - off)), y: quant(d.y1 + u.y * (along - off)) };
    /* never onto the collector itself, where there is no main to put a Y in */
    if (p.items.some((i) => i.type === 'unit' && Math.hypot(i.x - at.x, i.y - at.y) < 1.5)) continue;
    if (off > 0.5 && onDuct(at, { x1: e.from.x, y1: e.from.y, x2: e.end.x, y2: e.end.y }) && !ductEnds(d).some((z) => Math.hypot(z.x - at.x, z.y - at.y) < 0.5)) return [seg(at, to)];
  }
  return [seg(a, b)];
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

/**
 * New runs take the height and the side of the duct they join. Both of a unit's connections meet at its centre on the
 * plan, so a run that touches a unit takes the side asked for, and brings along any run it joins that had no unit yet.
 */
export const addDucts = (p: Project, segs: Seg[], as: { z?: number; second?: boolean } = {}): Project => {
  if (!segs.length) return p;
  const first = { x: segs[0].x1, y: segs[0].y1 }, last = { x: segs[segs.length - 1].x2, y: segs[segs.length - 1].y2 };
  const unit = (z: XY) => p.items.some((i) => i.type === 'unit' && key(i) === key(z));
  const joined = [first, last].filter((q) => !unit(q)).map((q) => p.ducts.find((d) => onDuct(q, d))).find(Boolean);
  const z = as.z ?? joined?.z;
  const added: Duct[] = segs.map((s) => ({ id: newId(), ...s, ...(z !== undefined && { z }) }));
  /* everything joined to the new run, not counting what only meets it at a unit */
  const touch = (x: Duct, y: Duct) => ductEnds(x).some((e) => !unit(e) && onDuct(e, y)) || ductEnds(y).some((e) => !unit(e) && onDuct(e, x));
  const run = [...added];
  for (const d of run) for (const o of p.ducts) if (!run.includes(o) && touch(d, o)) run.push(o);
  const old = run.filter((d) => !added.includes(d)), fed = old.filter((d) => ductEnds(d).some(unit));
  const direct = unit(first) || unit(last);
  const second = direct ? !!as.second : fed.length ? !!fed[0].second : joined ? !!joined.second : !!as.second;
  /* a run already on a unit keeps its side; anything else follows the new one */
  const flip = new Set(fed.length ? [] : old.map((d) => d.id));
  const sided = (d: Duct): Duct => { const n = { ...d, second: true as const }; if (!second) delete (n as Duct).second; return n; };
  return { ...p, ducts: [...p.ducts.map((d) => (flip.has(d.id) ? sided(d) : d)), ...added.map(sided)] };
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

export const DEFAULT_CFM: Record<ItemType, number> = { unit: 4000, out: 500, fan: 1500, damper: 0 };

/** Put down an outlet, machine, unit or fan. Tapping one already there picks it: a second on top would double the air. */
export function placeItem(p: Project, type: ItemType, w: XY, reach: number, z?: number): { p: Project; id: string; made: boolean } {
  /* a collector or unit placed just off the end of a duct is meant to be on it */
  const tip = type === 'unit' ? p.ducts.flatMap(ductEnds).find((q) => Math.hypot(q.x - w.x, q.y - w.y) <= Math.max(0.5, reach)) : undefined;
  const at = type === 'out' || type === 'damper' ? snapPoint(p, w, reach, false) : tip ?? anywhere(p, w);
  const there = itemAt(p, type, at, Math.max(0.5, reach));
  if (there) return { p, id: there.id, made: false };
  const id = newId();
  /* a new machine starts as a table saw, a collector at a small shop size; both are changed in the panel */
  const start = type === 'damper' ? { cfm: 0, name: '' } : p.settings.system === 'dust' ? (type === 'out' ? { cfm: 400, name: 'Table saw', open: '4' } : { cfm: 1200, name: '' }) : { cfm: DEFAULT_CFM[type], name: '' };
  return { p: { ...p, items: [...p.items, { id, type, x: at.x, y: at.y, ...start, ...(z !== undefined && { z }) }] }, id, made: true };
}

/** A door or window on the outside wall nearest the spot, kept from running past the corners. */
export function addOpening(p: Project, at: XY, kind: OpeningKind): { p: Project; id: string } {
  const id = newId();
  /* a hole in the floor goes where it is tapped, inside the building */
  if (kind === 'floor') {
    const q = inBuilding(p, at), { width, height } = OPENINGS.floor;
    return { p: { ...p, openings: [...p.openings, { id, name: '', x: q.x, y: q.y, width, height, vertical: false, kind }] }, id };
  }
  const wall = onWall(p, at), along = wall.vertical ? p.settings.width : p.settings.length;
  const width = Math.min(OPENINGS[kind].width, along), c = wall.vertical ? 'y' : 'x';
  wall[c] = quant(Math.min(along - width / 2, Math.max(width / 2, wall[c])));
  return { p: { ...p, openings: [...p.openings, { id, name: '', width, kind, ...wall }] }, id };
}

const dropEmpty = (p: Project, keep?: string): Project => ({ ...p, ducts: p.ducts.filter((d) => d.id === keep || d.x1 !== d.x2 || d.y1 !== d.y2) });

/** Move the selected thing by dx,dy feet from where it was, stretching anything joined to it. */
export function move(from: Project, ref: Ref, dx: number, dy: number, reach: number): Project {
  const p = shift(from, ref, dx, dy, reach);
  return ref.kind === 'duct' || ref.kind === 'item' ? rejoin(from, p) : p;
}

/** A branch or machine that met a slanted duct partway along still meets it after either one has moved. */
function rejoin(from: Project, p: Project): Project {
  const now = (id: string) => p.ducts.find((d) => d.id === id);
  const spot = (d: Duct) => [d.x1, d.y1, d.x2, d.y2].join();
  /* putting a branch back can move what hangs on the branch, so go round until nothing changes */
  for (let pass = 0; pass < 5; pass++) {
    const before = p.ducts.map(spot).join(';');
    for (const host of from.ducts) {
      const next = now(host.id);
      if (!next) continue;
      const moved = spot(host) !== spot(next);
      const mid = (z: XY) => onDuct(z, host) && !ductEnds(host).some((e) => key(e) === key(z));
      /* where a point that was on the old line belongs on the new one */
      const onNew = (z: XY): XY => {
        const t = Math.hypot(z.x - host.x1, z.y - host.y1) / Math.hypot(host.x2 - host.x1, host.y2 - host.y1);
        return { x: quant(next.x1 + (next.x2 - next.x1) * t), y: quant(next.y1 + (next.y2 - next.y1) * t) };
      };
      for (const old of from.ducts) {
        const d = now(old.id);
        if (old.id === host.id || !d || !(slanted(host) || slanted(old) || slanted(next) || slanted(d))) continue;
        ductEnds(old).forEach((z, k) => {
          if (!mid(z)) return;
          const end = ductEnds(d)[k], other = ductEnds(d)[1 - k];
          /* an angled branch keeps its angle: it meets the main wherever its own line now crosses it */
          const along = slanted(old) ? { x: ductEnds(old)[k].x - ductEnds(old)[1 - k].x, y: ductEnds(old)[k].y - ductEnds(old)[1 - k].y } : { x: end.x - other.x, y: end.y - other.y };
          if (!slanted(old) && onDuct(end, next)) return;
          const den = along.x * (next.y2 - next.y1) - along.y * (next.x2 - next.x1);
          const t = den ? ((next.x1 - other.x) * (next.y2 - next.y1) - (next.y1 - other.y) * (next.x2 - next.x1)) / den : -1;
          const hit = { x: quant(other.x + along.x * t), y: quant(other.y + along.y * t) };
          const to = t > 0 && onDuct(hit, next) && (slanted(old) || !moved) ? hit : onDuct(end, next) ? end : onNew(z);
          d[`x${k ? 2 : 1}`] = to.x;
          d[`y${k ? 2 : 1}`] = to.y;
        });
      }
      if (moved && (slanted(host) || slanted(next)))
        for (const i of p.items) {
          const was = from.items.find((o) => o.id === i.id);
          if (was && i.type !== 'fan' && mid(was) && !onDuct(i, next)) Object.assign(i, onNew(was));
        }
    }
    if (p.ducts.map(spot).join(';') === before) break;
  }
  return p;
}

function shift(from: Project, ref: Ref, dx: number, dy: number, reach: number): Project {
  const p = structuredClone(from), s = p.settings;
  dx = snapValue(dx, s.snap);
  dy = snapValue(dy, s.snap);
  const clamp = (v: number, max: number) => quant(Math.min(Math.max(0, max), Math.max(0, v)));
  if (ref.kind === 'extra') {
    const f = p.extraFittings.find((q) => q.id === ref.id);
    if (f?.at) { f.at.x = quant(f.at.x + dx); f.at.y = quant(f.at.y + dy); }
    return p;
  }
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
    if (o?.kind === 'floor') { Object.assign(o, inBuilding(p, { x: o.x + dx, y: o.y + dy })); return p; }
    if (o) {
      /* slid along its wall, or onto the next one, but never past a corner */
      const w = onWall(p, { x: o.x + dx, y: o.y + dy }), along = w.vertical ? s.width : s.length, c = w.vertical ? 'y' : 'x';
      w[c] = quant(Math.min(Math.max(o.width / 2, w[c]), Math.max(o.width / 2, along - o.width / 2)));
      Object.assign(o, w);
    }
    return p;
  }
  if (ref.kind === 'item') {
    const o = p.items.find((i) => i.id === ref.id);
    if (!o) return p;
    const old = { x: o.x, y: o.y };
    const joined = p.ducts.filter((d) => ductEnds(d).some((z) => key(z) === key(old)));
    const raw = { x: o.x + dx, y: o.y + dy };
    const q = o.type === 'damper' ? snapPoint(p, raw, reach, false, []) : o.type !== 'out' ? anywhere(p, raw) : !joined.length ? snapPoint(p, raw, reach, false) : inBuilding(p, raw);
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
    const was = { ...o }, slid = (z: XY): XY => ({ x: quant(z.x + dx), y: quant(z.y + dy) });
    for (const i of p.items) if (i.type !== 'fan' && onDuct(i, was)) Object.assign(i, slid(i));
    for (const d of p.ducts) {
      ductEnds(d).forEach((z, k) => { if (d === o || onDuct(z, was)) { const n = slid(z); d[`x${k ? 2 : 1}`] = n.x; d[`y${k ? 2 : 1}`] = n.y; } });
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
  const was = o[`${c}1`];
  /* duct may be carried out through a wall */
  const by = v ? dx : dy, g = by ? quant(snapValue(was + by, s.snap)) - was : 0;
  const G = p.ducts.filter((d) => run.has(d.id)).map((d) => ({ ...d }));
  for (const i of p.items) if (i.type !== 'fan' && G.some((d) => onDuct(i, d))) i[c] = quant(i[c] + g);
  for (const d of p.ducts) {
    if (run.has(d.id)) { d[`${c}1`] = quant(d[`${c}1`] + g); d[`${c}2`] = quant(d[`${c}2`] + g); }
    else if (slanted(d) || (d.x1 === d.x2) !== v) ductEnds(d).forEach((z, k) => { if (G.some((q) => onDuct(z, q))) d[`${c}${k ? 2 : 1}`] = quant(d[`${c}${k ? 2 : 1}`] + g); });
  }
  return dropEmpty(p, ref.id);
}

/**
 * Make a duct this long by moving whichever end has nothing joined to it, along its own line.
 * Returns words saying why not when both ends are joined, so nothing is cut off.
 */
export function setLength(from: Project, ductId: string, len: number): Project | string {
  const d = from.ducts.find((x) => x.id === ductId);
  if (!d) return 'That duct is gone.';
  if (!(len >= 0.5 && len <= 600)) return 'Type a length from 6" to 600 ft.';
  /* an end sitting on the side of another duct is joined to it too */
  const joined = (q: XY) => from.items.some((i) => i.type !== 'fan' && key(i) === key(q))
    || from.ducts.some((o) => o.id !== ductId && (ductEnds(o).some((e) => key(e) === key(q)) || onDuct(q, o)));
  const [a, b] = ductEnds(d), free = !joined(b) ? 2 : !joined(a) ? 1 : 0;
  if (!free) return 'Both ends are joined to something. Drag an end in 2D, or move what it joins.';
  const p = structuredClone(from), e = p.ducts.find((x) => x.id === ductId)!;
  const still = free === 2 ? a : b, u = heading(still, free === 2 ? b : a);
  const x = quant(still.x + u.x * len), y = quant(still.y + u.y * len);
  if (free === 2) { e.x2 = x; e.y2 = y; } else { e.x1 = x; e.y1 = y; }
  /* shortening must not leave a branch, outlet or machine that was on this duct hanging in the air */
  const on = [...from.items.filter((i) => i.type !== 'fan'), ...from.ducts.filter((o) => o.id !== ductId).flatMap(ductEnds)];
  if (on.some((q) => onDuct(q, d) && !onDuct(q, e))) return 'Something joins this duct past that length. Move it or delete it first, or type a longer length.';
  return p;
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

/**
 * Put the building's walls somewhere else: left, top, right and bottom are where they go, in feet as measured now.
 * Everything drawn, and the floor plan picture, stays put; the walls are what move. Coordinates are counted from the
 * top left corner, so moving that corner renumbers everything else.
 */
export function resizeBuilding(from: Project, left: number, top: number, right: number, bottom: number): { p: Project; left: number; top: number } {
  const p = structuredClone(from), s = p.settings;
  /* the size the app accepts */
  const size = (v: number) => Math.min(600, Math.max(10, quant(v)));
  const L = size(right - left), W = size(bottom - top);
  /* when a size hits its limit, the wall that was not dragged stays */
  const l = quant(left !== 0 && right === from.settings.length ? right - L : left), t = quant(top !== 0 && bottom === from.settings.width ? bottom - W : top);
  s.length = L;
  s.width = W;
  const by = <T extends XY>(z: T) => { z.x = quant(z.x - l); z.y = quant(z.y - t); };
  p.rooms.forEach(by);
  p.items.forEach(by);
  p.ducts.forEach((d) => { d.x1 = quant(d.x1 - l); d.x2 = quant(d.x2 - l); d.y1 = quant(d.y1 - t); d.y2 = quant(d.y2 - t); });
  if (p.background) { p.background.x -= l; p.background.y -= t; }
  /* doors belong to their wall */
  p.openings.forEach((o) => {
    /* a hole in the floor stays where it is in the building */
    if (o.kind === 'floor') { o.x = quant(o.x - l); o.y = quant(o.y - t); return; }
    if (o.vertical) { o.x = o.x > from.settings.length / 2 ? L : 0; o.y = quant(Math.min(W, Math.max(0, o.y - t))); }
    else { o.y = o.y > from.settings.width / 2 ? W : 0; o.x = quant(Math.min(L, Math.max(0, o.x - l))); }
  });
  return { p, left: l, top: t };
}

/** Nearest point on an outside wall, for doors and other wall openings. */
export function onWall(p: Project, v: XY): { x: number; y: number; vertical: boolean } {
  const { length: L, width: W } = p.settings, q = inBuilding(p, v);
  const d = [q.x, L - q.x, q.y, W - q.y], i = d.indexOf(Math.min(...d));
  return i < 2 ? { x: i ? L : 0, y: q.y, vertical: true } : { x: q.x, y: i === 3 ? W : 0, vertical: false };
}

export function remove(p: Project, ref: Ref): Project {
  /* a made fitting only comes off the plan: it stays in Fittings and on the list */
  if (ref.kind === 'extra') return { ...p, extraFittings: p.extraFittings.map((q) => { if (q.id !== ref.id) return q; const { at: _, ...rest } = q; return rest; }) };
  const k = ({ room: 'rooms', duct: 'ducts', item: 'items', opening: 'openings' } as const)[ref.kind];
  return { ...p, [k]: (p[k] as { id: string }[]).filter((x) => x.id !== ref.id) };
}

export function splitAir(p: Project): Project {
  /* grilles on an exhaust fan's duct are the fan's, not the unit's: they keep their own air */
  const N = calc(p).N, supply = (i: Project['items'][number]) => i.type === 'out' && !N[key(i)]?.fan;
  const u = p.items.filter((i) => i.type === 'unit').reduce((a, i) => a + i.cfm, 0), l = p.items.filter(supply);
  if (!u || !l.length) return p;
  const b = Math.floor(u / l.length);
  let n = 0;
  return { ...p, items: p.items.map((i) => (supply(i) ? { ...i, cfm: b + (n++ < u - b * l.length ? 1 : 0) } : i)) };
}
