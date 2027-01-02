/* The 2D drawing. Coordinates are feet; `view` says which part of the building is on screen. */
import { calcOf } from './calcOf';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { blows, ductEnds, faceOf, key, type Calc, type XY, nearestOn } from '../core/calc';
import { addDucts, addOpening, placeItem, anywhere, extent, connect, dragEnd, exactEnd, inBuilding, move, onWall, quant, resizeRoom, newRun, resizeBuilding, snapPoint, snapValue, straighten, type Ref } from '../core/edit';
import { inInches, unitLabel, feet, parseFeet, whole } from '../core/format';
import { joinSpots } from '../core/report';
import { dustBin, housing, newId, type Duct, type Project } from '../core/types';
import { looking, useStore, type Selection } from '../state/store';
import { BottomStrip, TopStrip, Zoom } from './Overlay';
import { snapOptions } from './Settings';
import { SnapToggle } from './SnapToggle';
import { OpeningPick } from './OpeningPick';
import { DrawSide, drawHeight, sideNames } from './DrawSide';
import { useSize } from './useSize';

/** `fitted` means the whole building is being shown, so it refits when the window or a panel changes size */
interface View { x: number; y: number; k: number; fitted?: boolean }
type Draw = { a: XY; to: XY; kind: 'duct' | 'room' | 'measure' | 'scale'; done?: boolean };
/* the tools that take two points */
const twoPoint = (t: string): t is Draw['kind'] => t === 'duct' || t === 'room' || t === 'measure' || t === 'scale';
type Drag =
  | { t: 'pan'; sx: number; sy: number; view: View }
  | { t: 'move'; ref: Ref; at: XY; from: Project; moved: boolean }
  | { t: 'end'; id: string; end: 0 | 1; from: Project }
  | { t: 'corner'; id: string; corner: number; from: Project }
  | { t: 'walls'; side: string; sx: number; sy: number; view: View; from: Project; moved: boolean }
  | { t: 'draw'; sx: number; sy: number; second: boolean }
  | { t: 'pinch' };

const HINT: Record<string, string> = {
  select: 'Tap anything to change it. Drag to move it. Drag a black wall or square to size the building. Drag empty space to pan.',
  duct: 'Drag from the unit or an existing duct to where the air should go, or tap the start, then the end. Type a length and press Enter for an exact run.',
  room: 'Drag a box to mark a room, or tap one corner and type a size such as 24x20.',
  connect: 'Tap the first duct, then the one to join it to.',
  opening: 'Pick what goes in below, then tap where it goes: a door, window or louver on a wall, a hole anywhere on the floor. Drag it to move it.',
  damper: 'Tap a straight duct where the fire damper goes, usually where the duct passes through a fire-rated wall.',
  fit: 'Pick a fitting you made in Fittings, in the panel, then tap where it goes on the plan.',
  bin: 'Tap where the dust bin stands, apart from the collector.',
  out: 'Tap where air should come out. Near a duct, it snaps on.',
  unit: 'Tap where the makeup air unit goes. It can be outside the walls.',
  fan: 'Tap where the fan sits. It can be outside the walls.',
  measure: 'Drag, or tap two points, to measure a distance.',
  scale: 'Set the scale: tap two points on the picture that you know the real distance between.',
};

const DUST_HINT: Record<string, string> = {
  duct: 'Drag from the collector or an existing duct toward the machines, or tap the start, then the end.',
  out: 'Tap beside the duct where the machine sits, then draw a branch from the main to it.',
  unit: 'Tap where the dust collector goes. It can be outside the walls.',
};

/** What the typed length means, in feet and inches: 12.6 is not 12 ft 6 in. */
function reads(kind: Draw['kind'], text: string): string {
  const parts = kind === 'room' ? text.split(/[x×]/i) : [text];
  const got = parts.map((t) => parseFeet(t));
  if (got.length !== (kind === 'room' ? 2 : 1) || got.some((n) => !n)) return inInches() ? (kind === 'room' ? 'Type like 288x240' : 'Type like 150 or 150 1/2') : kind === 'room' ? "Type like 24x20 or 24'6x20" : "Type like 12.5 or 12' 6";
  return '= ' + got.map((n) => feet(n!)).join(' × ');
}

const pth = (p: XY[]) => 'M' + p.map((q) => q.x.toFixed(3) + ' ' + q.y.toFixed(3)).join('L') + 'Z';

export function Plan() {
  const project = useStore((s) => s.project)!;
  const { sel, tool, focus, showJoins } = useStore();
  const [box, size] = useSize<HTMLDivElement>();
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View | null>(() => (looking.plan[project.id] as View | undefined) ?? null);
  const [draw, setDraw] = useState<Draw | null>(null);
  const [typed, setTyped] = useState('');
  /* where a mouse click would land, shown before clicking */
  const [hover, setHover] = useState<XY | null>(null);
  /* the Connect tool: the duct tapped first, and what happened on the second tap */
  const [first, setFirst] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const c = useMemo(() => calcOf(project), [project]);
  const drawZ = useStore((st) => st.drawZ);
  const s = project.settings;

  /* leaves room for the hint above and the buttons below */
  const fitted = (): View => {
    const top = size.h > 330 ? 34 : 10, bottom = 52, e = extent(project), k = Math.max(1, Math.min(size.w / (e.x1 - e.x0 + 14), (size.h - top - bottom) / (e.y1 - e.y0 + 12)));
    return { x: (e.x0 + e.x1) / 2, y: (e.y0 + e.y1) / 2 + (bottom - top) / 2 / k, k, fitted: true };
  };
  const fit = () => { if (size.w) setView(fitted()); };
  useEffect(() => { if (size.w && (!view || view.fitted)) fit(); }, [size.w, size.h, s.length, s.width]);
  useEffect(() => { if (view) looking.plan[project.id] = view; }, [view]);
  useEffect(() => { setDraw(null); setTyped(''); setHover(null); setFirst(null); setSaid(''); }, [tool]);
  useEffect(() => {
    if (!focus || !size.w) return;
    setView({ x: focus.x, y: focus.y, k: Math.max((view ?? fitted()).k, 16) });
    useStore.setState({ focus: null });
  }, [focus, size.w]);

  const v = view ?? { x: 0, y: 0, k: 10 };
  const k = v.k, fs = 13 / k;
  const zoomAt = (factor: number, sx: number, sy: number, from = v) => {
    const nk = Math.min(200, Math.max(1, from.k * factor));
    const wx = from.x + (sx - size.w / 2) / from.k, wy = from.y + (sy - size.h / 2) / from.k;
    setView({ k: nk, x: wx - (sx - size.w / 2) / nk, y: wy - (sy - size.h / 2) / nk });
  };
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  const screen = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const world = (q: { x: number; y: number }): XY => ({ x: v.x + (q.x - size.w / 2) / k, y: v.y + (q.y - size.h / 2) / k });
  const reach = 14 / k;
  /* scale points are taken exactly where tapped: the picture may reach past the building */
  const snapFor = (kind: Draw['kind'], w: XY, from?: XY) => {
    if (kind === 'scale') return w;
    if (kind !== 'duct') return inBuilding(project, w);
    const at = snapPoint(project, w, reach);
    return from ? straighten(project, from, at, Math.max(0.5, reach)) : at;
  };
  const cancelDraw = () => { setDraw(null); setTyped(''); };

  const finish = (d: Draw) => {
    const st = useStore.getState();
    if (d.kind === 'measure' || d.kind === 'scale') return setDraw({ ...d, done: true });
    cancelDraw();
    /* one thing drawn, then back to Select */
    if (d.kind === 'duct') {
      const routed = newRun(st.project!, d.a, d.to);
      st.commit(addDucts(st.project!, routed, { z: drawHeight(), second: st.drawSecond }));
      /* the next run starts on the usual side again */
      useStore.setState({ drawSecond: false });
      useStore.setState(routed.length ? { sel: null, tool: 'select' } : { sel: null });
      return;
    }
    const w = quant(Math.abs(d.a.x - d.to.x)), h = quant(Math.abs(d.a.y - d.to.y));
    if (w < 1 || h < 1) return;
    const id = newId();
    st.commit({ ...st.project!, rooms: [...st.project!.rooms, { id, name: '', x: Math.min(d.a.x, d.to.x), y: Math.min(d.a.y, d.to.y), w, h }] });
    useStore.setState({ sel: { kind: 'room', id }, tool: 'select' });
  };

  /* stretch the picture about the first point so the two points are the typed distance apart */
  const applyScale = () => {
    const real = parseFeet(typed), bg = project.background;
    if (!draw || !bg || !real || real <= 0) return;
    const f = real / Math.hypot(draw.to.x - draw.a.x, draw.to.y - draw.a.y);
    useStore.getState().commit({ ...project, background: { ...bg, ftPerPx: bg.ftPerPx * f, x: draw.a.x - (draw.a.x - bg.x) * f, y: draw.a.y - (draw.a.y - bg.y) * f } });
    cancelDraw();
    useStore.setState({ tool: 'select' });
  };

  const enterTyped = () => {
    if (!draw) return;
    if (draw.kind === 'duct') {
      const len = parseFeet(typed);
      if (len && len > 0) finish({ ...draw, to: exactEnd(draw.a, draw.to, len) });
    } else if (draw.kind === 'room') {
      const [w, h] = typed.split(/[x×]/i).map((t) => parseFeet(t ?? ''));
      if (w && h) finish({ ...draw, to: { x: draw.a.x + (draw.to.x < draw.a.x ? -w : w), y: draw.a.y + (draw.to.y < draw.a.y ? -h : h) } });
    }
  };

  /* typing a number while a run is being drawn goes straight into the length box */
  useEffect(() => {
    if (!draw || draw.kind === 'measure' || draw.kind === 'scale') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (/^[\d.]$/.test(e.key)) { e.preventDefault(); setTyped((t) => t + e.key); document.getElementById('exact')?.focus(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [draw]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { cancelDraw(); if (drag.current) { if (drag.current.t === 'walls') setView(drag.current.view); drag.current = null; useStore.getState().cancel(); } } };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);

  const down = (e: React.PointerEvent) => {
    const q = screen(e), w = world(q);
    svg.current!.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, q);
    (document.activeElement as HTMLElement | null)?.blur?.();
    box.current?.closest<HTMLElement>('.plan')?.focus({ preventScroll: true });
    if (pointers.current.size === 2) { if (drag.current?.t === 'move' || drag.current?.t === 'end' || drag.current?.t === 'walls') { if (drag.current.t === 'walls') setView(drag.current.view); useStore.getState().cancel(); } drag.current = { t: 'pinch' }; cancelDraw(); return; }
    if (e.button === 1) { drag.current = { t: 'pan', sx: q.x, sy: q.y, view: v }; return; }
    if (e.button) return;
    const st = useStore.getState();
    if (tool === 'connect') {
      /* by distance, so an elbow or branch drawn over the duct's end does not get in the way */
      const off = (d: Duct) => { const n = nearestOn(w, d); return Math.hypot(w.x - n.x, w.y - n.y); };
      const hit = project.ducts.filter((d) => off(d) <= Math.max(1.5, reach)).sort((a, b) => off(a) - off(b))[0];
      if (!hit) { setFirst(null); setSaid(''); drag.current = { t: 'pan', sx: q.x, sy: q.y, view: v }; return; }
      if (!first) { setFirst(hit.id); setSaid('Now tap the duct to join it to.'); return; }
      const done = connect(project, first, hit.id);
      if ('why' in done) { setSaid(done.why); return; }
      st.commit(done.p);
      useStore.setState({ tool: 'select', sel: null });
      return;
    }
    if (twoPoint(tool)) {
      if (draw && !draw.done) { setDraw({ ...draw, to: snapFor(tool, w, draw.a) }); drag.current = { t: 'draw', sx: q.x, sy: q.y, second: true }; return; }
      const a = snapFor(tool, w);
      setTyped('');
      setDraw({ a, to: a, kind: tool });
      drag.current = { t: 'draw', sx: q.x, sy: q.y, second: false };
      return;
    }
    if (tool === 'fit') {
      const id = st.placeFit;
      if (!id) { setSaid('First pick a fitting in the panel.'); return; }
      st.commit({ ...project, extraFittings: project.extraFittings.map((q) => (q.id === id ? { ...q, at: { ...q.at, ...anywhere(project, w) } } : q)) });
      useStore.setState({ sel: { kind: 'extra', id }, tool: 'select', placeFit: null });
      return;
    }
    if (tool === 'bin') {
      const id = st.binFor, at = anywhere(project, w);
      if (id) st.commit({ ...project, items: project.items.map((i) => (i.id === id ? { ...i, binX: at.x, binY: at.y } : i)) });
      useStore.setState({ sel: id ? { kind: 'item', id } : null, tool: 'select', binFor: null });
      return;
    }
    if (tool === 'out' || tool === 'unit' || tool === 'fan' || tool === 'damper') {
      const put = placeItem(project, tool, w, reach);
      if (put.made) st.commit(put.p);
      useStore.setState({ sel: { kind: 'item', id: put.id }, tool: 'select' });
      return;
    }
    if (tool === 'opening') {
      const put = addOpening(project, w, st.opening);
      st.commit(put.p);
      useStore.setState({ sel: { kind: 'opening', id: put.id }, tool: 'select' });
      return;
    }
    let t = e.target as SVGElement;
    /* the wall handles give way to anything else under the pointer: a handle, a door, a duct or a machine */
    if (t.getAttribute('data-b')) {
      const under = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.matches('[data-h],[data-c]') || !['room', null, undefined].includes(x.closest('[data-k]')?.getAttribute('data-k')));
      if (under) t = under as SVGElement;
    }
    const f = t.getAttribute('data-f');
    if (f) { useStore.setState({ sel: { kind: 'fitting', id: f } }); return; }
    const end = t.getAttribute('data-h');
    if (end != null && sel?.kind === 'duct') { drag.current = { t: 'end', id: sel.id, end: +end as 0 | 1, from: project }; return; }
    const corner = t.getAttribute('data-c');
    if (corner != null && sel?.kind === 'room') { drag.current = { t: 'corner', id: sel.id, corner: +corner, from: project }; return; }
    /* the black outline of the building: a square resizes it, the line itself slides it over the picture */
    const side = t.getAttribute('data-b');
    if (side) { useStore.setState({ sel: null }); drag.current = { t: 'walls', side, sx: q.x, sy: q.y, view: { x: v.x, y: v.y, k: v.k }, from: project, moved: false }; return; }
    const hit = t.closest('[data-k]');
    if (!hit) { useStore.setState({ sel: null }); drag.current = { t: 'pan', sx: q.x, sy: q.y, view: v }; return; }
    const ref = { kind: hit.getAttribute('data-k') as Ref['kind'], id: hit.getAttribute('data-id')! };
    useStore.setState({ sel: ref });
    drag.current = { t: 'move', ref, at: w, from: project, moved: false };
  };

  const moveTo = (e: React.PointerEvent) => {
    const q = screen(e), w = world(q), prev = pointers.current.get(e.pointerId);
    const d = drag.current;
    if (d?.t === 'pinch') {
      if (!prev || pointers.current.size < 2) return;
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y), after = Math.hypot(q.x - other.x, q.y - other.y);
      const mid = { x: (q.x + other.x) / 2, y: (q.y + other.y) / 2 };
      pointers.current.set(e.pointerId, q);
      const panned = { k: v.k, x: v.x - (q.x - prev.x) / 2 / v.k, y: v.y - (q.y - prev.y) / 2 / v.k };
      if (before > 0) zoomAt(after / before, mid.x, mid.y, panned);
      return;
    }
    if (prev) pointers.current.set(e.pointerId, q);
    if (e.pointerType === 'mouse' && !d && (twoPoint(tool) ? tool !== 'scale' && !(draw && !draw.done) : tool === 'out' || tool === 'unit' || tool === 'fan' || tool === 'damper'))
      setHover(tool === 'duct' || tool === 'out' || tool === 'damper' ? snapPoint(project, w, reach, tool === 'duct') : tool === 'unit' || tool === 'fan' ? anywhere(project, w) : inBuilding(project, w));
    else if (hover) setHover(null);
    if (draw && !draw.done && twoPoint(tool)) setDraw({ ...draw, to: snapFor(tool, w, draw.a) });
    if (!d) return;
    const st = useStore.getState();
    if (d.t === 'pan') setView({ k: d.view.k, x: d.view.x - (q.x - d.sx) / d.view.k, y: d.view.y - (q.y - d.sy) / d.view.k });
    else if (d.t === 'move') {
      const dx = w.x - d.at.x, dy = w.y - d.at.y;
      if (!d.moved && Math.hypot(dx, dy) * k < 4) return;
      d.moved = true;
      st.preview(move(d.from, d.ref, dx, dy, reach));
    } else if (d.t === 'walls') {
      const dx = (q.x - d.sx) / d.view.k, dy = (q.y - d.sy) / d.view.k;
      if (!d.moved && Math.hypot(q.x - d.sx, q.y - d.sy) < (d.side === 'move' ? 8 : 4)) return;
      d.moved = true;
      const { length: L, width: W } = d.from.settings, all = d.side === 'move';
      /* walls land on whole inches at the coarsest, so sizes read cleanly */
      const at = (z: number) => snapValue(z, Math.max(1, d.from.settings.snap));
      /* sliding moves both walls by the same step, so the size cannot change */
      const next = resizeBuilding(d.from, all || d.side.includes('w') ? at(dx) : 0, all || d.side.includes('n') ? at(dy) : 0,
        all ? L + at(dx) : d.side.includes('e') ? at(L + dx) : L, all ? W + at(dy) : d.side.includes('s') ? at(W + dy) : W);
      st.preview(next.p);
      /* the picture and everything drawn stay still on the screen */
      setView({ k: d.view.k, x: d.view.x - next.left, y: d.view.y - next.top });
    } else if (d.t === 'end') st.preview(dragEnd(d.from, d.id, d.end, w, reach));
    else if (d.t === 'corner') st.preview(resizeRoom(d.from, d.id, d.corner, w, reach));
  };

  const up = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (d?.t === 'pinch') { if (!pointers.current.size) drag.current = null; return; }
    drag.current = null;
    if (!d) return;
    if (((d.t === 'move' || d.t === 'walls') && d.moved) || d.t === 'end' || d.t === 'corner') useStore.getState().commit();
    if (d.t === 'draw' && draw) {
      const q = screen(e);
      if (d.second || Math.hypot(q.x - d.sx, q.y - d.sy) > 8) {
        const done = { ...draw, to: snapFor(draw.kind, world(q), draw.a) };
        if (key(done.a) !== key(done.to)) finish(done);
      }
    }
  };

  /* keys for the drawing itself: arrows move the view, Shift+arrows move the selected thing */
  useEffect(() => {
    const el = box.current?.closest('.plan');
    const keys = (e: Event) => {
      const { key: pressed, shiftKey } = e as KeyboardEvent;
      const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[pressed];
      if (!by || e.target !== el) return;
      e.preventDefault();
      if (shiftKey && sel && sel.kind !== 'fitting') {
        const step = (s.snap || 1) / 12, st = useStore.getState();
        st.commit(move(st.project!, sel, by[0] * step, by[1] * step, step / 4));
      } else setView({ k, x: v.x + (by[0] * 60) / k, y: v.y + (by[1] * 60) / k });
    };
    el?.addEventListener('keydown', keys);
    return () => el?.removeEventListener('keydown', keys);
  });

  const picked = useMemo(() => ({ kind: 'duct' as const, id: first! }), [first]);
  const empty = !project.items.length && !project.ducts.length && !project.rooms.length;
  const vb = `${v.x - size.w / 2 / k} ${v.y - size.h / 2 / k} ${size.w / k || 1} ${size.h / k || 1}`;

  return (
    <div className="fill" ref={box}>
      <svg
        ref={svg} viewBox={vb} role="img" aria-label="Floor plan with ductwork" data-testid="plan"
        data-view={`${v.x},${v.y},${v.k}`}
        style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}
        onPointerDown={down} onPointerMove={moveTo} onPointerUp={up}
        onPointerLeave={() => setHover(null)}
        onPointerCancel={() => { pointers.current.clear(); drag.current = null; cancelDraw(); useStore.getState().cancel(); }}
      >
        {view && <Drawing project={project} c={c} k={k} sel={tool === 'connect' && first ? picked : sel} />}
        {tool === 'select' && (
          <g data-testid="walls">
            <rect data-b="move" x={0} y={0} width={s.length} height={s.width} fill="none" stroke="transparent" strokeWidth={14 / k} pointerEvents="stroke" style={{ cursor: 'move' }} />
            {([['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]] as const).map(([side, fx, fy]) => (
              <rect key={side} data-b={side} data-testid={'wall-' + side} x={s.length * fx - 6 / k} y={s.width * fy - 6 / k} width={12 / k} height={12 / k} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={2 / k} style={{ cursor: `${side}-resize` }} />
            ))}
            <Label x={s.length / 2} y={-12 / k} fs={fs} k={k}>{feet(s.length) + ' × ' + feet(s.width)}</Label>
          </g>
        )}
        {draw && <Ghost project={project} draw={draw} k={k} fs={fs} />}
        {hover && !(draw && !draw.done) && (
          <g pointerEvents="none" data-testid="snap">
            <path d={`M${hover.x - 9 / k} ${hover.y}h${18 / k}M${hover.x} ${hover.y - 9 / k}v${18 / k}`} stroke="var(--ink)" strokeWidth={1.5 / k} />
            <Label x={hover.x + 12 / k} y={hover.y - 10 / k} fs={fs} k={k} textAnchor="start">{feet(hover.x) + ' , ' + feet(hover.y)}</Label>
          </g>
        )}
      </svg>
      <TopStrip hint={empty && tool === 'select' ? (s.system === 'dust' ? 'To start, choose Collector and tap where it goes. Then choose Duct and drag from it toward the machines.' : 'To start, choose Makeup unit and tap where it goes. Then choose Duct and drag from the unit.') : (tool === 'connect' && said) || (s.system === 'dust' && DUST_HINT[tool]) || HINT[tool]} />
      <BottomStrip>
        {draw?.kind === 'scale' && draw.done && (
          <form className="exact" onSubmit={(e) => { e.preventDefault(); applyScale(); }}>
            <label>
              {unitLabel('Real distance between the points, ft')}
              <input id="exact" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} inputMode="decimal" autoComplete="off" />
            </label>
            <button type="submit">Apply</button>
            <button type="button" onClick={cancelDraw}>Cancel</button>
          </form>
        )}
        {draw && (draw.kind === 'duct' || draw.kind === 'room') && (
          <form className="exact" onSubmit={(e) => { e.preventDefault(); enterTyped(); }}>
            <label>
              {draw.kind === 'duct' ? unitLabel('Exact length, ft') : inInches() ? 'Size, in (288x240)' : 'Size, ft (24x20)'}
              <input id="exact" value={typed} onChange={(e) => setTyped(e.target.value)} inputMode={draw.kind === 'duct' ? 'decimal' : 'text'} autoComplete="off" />
            </label>
            <button type="submit">Draw</button>
            {typed && <output className="reads">{reads(draw.kind, typed)}</output>}
            <button type="button" onClick={cancelDraw}>Cancel</button>
          </form>
        )}
        {tool === 'duct' && (
          <>
            <DrawSide />
            <label className="snap">{unitLabel('Height, ft')}
              <input aria-label={unitLabel('Height, ft')} size={4} inputMode="decimal" placeholder="auto" value={drawZ} onChange={(e) => useStore.setState({ drawZ: e.target.value })} />
            </label>
          </>
        )}
        {tool === 'opening' && <OpeningPick />}
        <button className="tick" aria-pressed={showJoins} title="Write each fitting's connection on the plan" onClick={() => useStore.setState({ showJoins: !showJoins })}>Connections</button>
        {showJoins && <span className="reads" data-testid="join-usual">{s.join ? `All fittings: ${s.join.toLowerCase()}, unless marked` : 'Set the usual connection in Settings'}</span>}
        <SnapToggle />
        <label className="snap">Snap
          <select aria-label="Snap" value={s.snap} onChange={(e) => { const st = useStore.getState(); st.commit({ ...st.project!, settings: { ...st.project!.settings, snap: +e.target.value } }); }}>
            {snapOptions(s.snap)}
          </select>
        </label>
        <Zoom zoom={(f) => zoomAt(f, size.w / 2, size.h / 2)} fit={fit} />
      </BottomStrip>
    </div>
  );
}

function Label({ x, y, fs, k, children, ...rest }: { x: number; y: number; fs: number; k: number; children: React.ReactNode } & React.SVGProps<SVGTextElement>) {
  return <text x={x} y={y} fontSize={fs} strokeWidth={3 / k} textAnchor="middle" {...rest}>{children}</text>;
}

const Drawing = memo(function Drawing({ project: P, c, k, sel }: { project: Project; c: Calc; k: number; sel: Selection }) {
  const s = P.settings, bg = P.background, fs = 13 / k, lw = 1.5 / k;
  const showJoins = useStore((st) => st.showJoins);
  const isSel = (kind: string, id: string) => sel?.kind === kind && sel.id === id;
  const step = k >= 14 ? 1 : k >= 5 ? 5 : 10;
  let grid = '';
  for (let x = 0; x <= s.length; x += step) grid += `M${x} 0V${s.width}`;
  for (let y = 0; y <= s.width; y += step) grid += `M0 ${y}H${s.length}`;
  /* the smallest of these that is no finer than the snap step and still far enough apart to see */
  const fine = s.snap ? [s.snap, 1, 3, 6, 12].filter((n) => n >= s.snap && n < step * 12).sort((a, b) => a - b).find((n) => (n / 12) * k >= 8) : undefined;
  const selDuct = sel?.kind === 'duct' ? P.ducts.find((d) => d.id === sel.id) : undefined;
  return (
    <>
      <rect x={0} y={0} width={s.length} height={s.width} fill="var(--sheet)" />
      {bg && <image data-testid="picture" href={bg.data} x={bg.x} y={bg.y} width={bg.w * bg.ftPerPx} height={bg.h * bg.ftPerPx} opacity={bg.fade} preserveAspectRatio="none" />}
      {fine !== undefined && (
        <>
          <pattern id="fine" width={fine / 12} height={fine / 12} patternUnits="userSpaceOnUse">
            <path d={`M0 0H${fine / 12}M0 0V${fine / 12}`} stroke="var(--grid)" strokeWidth={1.2 / k} fill="none" />
          </pattern>
          <rect data-testid="fine-grid" x={0} y={0} width={s.length} height={s.width} fill="url(#fine)" opacity={0.6} pointerEvents="none" />
        </>
      )}
      <path d={grid} stroke="var(--grid)" strokeWidth={(fine !== undefined ? 2 : 1) / k} fill="none" />
      {P.rooms.map((r) => (
        <rect key={r.id} data-k="room" data-id={r.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="var(--soft)" fillOpacity={bg ? 0.2 : 0.7} stroke={isSel('room', r.id) ? 'var(--duct)' : 'var(--mut)'} strokeWidth={(isSel('room', r.id) ? 4 : 2) / k} />
      ))}
      <rect x={0} y={0} width={s.length} height={s.width} fill="none" stroke="var(--ink)" strokeWidth={4 / k} pointerEvents="none" />
      {P.openings.filter((o) => o.kind === 'floor').map((o) => {
        const w = o.width, h = o.height ?? 2, on = isSel('opening', o.id);
        return (
          <g key={o.id} data-k="opening" data-id={o.id} data-testid="hole">
            <rect x={o.x - w / 2} y={o.y - h / 2} width={w} height={h} fill="var(--sheet)" stroke={on ? 'var(--duct)' : 'var(--ink)'} strokeWidth={(on ? 3 : 1.5) / k} strokeDasharray={`${5 / k} ${3 / k}`} />
            <path d={`M${o.x - w / 2} ${o.y - h / 2}l${w} ${h}m0 ${-h}l${-w} ${h}`} stroke="var(--mut)" strokeWidth={1 / k} />
            {k >= 6 && <Label x={o.x} y={o.y + h / 2 + fs * 1.2} fs={fs} k={k}>{o.name || 'Floor hole'}</Label>}
          </g>
        );
      })}
      {P.openings.filter((o) => o.kind !== 'floor').map((o) => (
        <g key={o.id} data-k="opening" data-id={o.id}>
          <path d={o.vertical ? `M${o.x} ${o.y - o.width / 2}v${o.width}` : `M${o.x - o.width / 2} ${o.y}h${o.width}`} stroke={isSel('opening', o.id) ? 'var(--duct)' : 'var(--sheet)'} strokeWidth={7 / k} />
          {o.kind && (() => {
            /* drawn along the wall, then turned to lie on it, with "in" pointing into the building */
            const half = o.width / 2, into = o.vertical ? (o.x > 0 ? 1 : -1) : (o.y > 0 ? -1 : 1), ink = isSel('opening', o.id) ? 'var(--duct)' : 'var(--ink)';
            const turn = o.vertical ? `matrix(0 1 ${into} 0 ${o.x} ${o.y})` : `matrix(1 0 0 ${into} ${o.x} ${o.y})`;
            const d = o.kind === 'door' ? `M${-half} 0v${o.width}A${o.width} ${o.width} 0 0 0 ${half} 0`
              : o.kind === 'window' ? `M${-half} -0.2h${o.width}v0.4h${-o.width}z M${-half} 0h${o.width}`
              : o.kind === 'louver' ? `M${-half} -0.3h${o.width}v0.6h${-o.width}z` + Array.from({ length: Math.max(2, Math.round(o.width * 2)) }, (_, i) => `M${-half + (i + 0.5) / 2} -0.3l0.3 0.6`).join('')
              : `M${-half} 0v1h${o.width}v-1`;
            return <path d={d} transform={turn} fill="none" stroke={ink} strokeWidth={1.5 / k} strokeDasharray={o.kind === 'overhead' ? `${5 / k} ${4 / k}` : undefined} />;
          })()}
          <path d={o.vertical ? `M${o.x} ${o.y - o.width / 2}v${o.width}` : `M${o.x - o.width / 2} ${o.y}h${o.width}`} stroke="var(--ink)" strokeWidth={1 / k} strokeDasharray={`${6 / k}`} />
          <path d={o.vertical ? `M${o.x} ${o.y - o.width / 2}v${o.width}` : `M${o.x - o.width / 2} ${o.y}h${o.width}`} stroke="transparent" strokeWidth={22 / k} />
        </g>
      ))}
      {c.E.map((e, i) => {
        const bad = !e.used || !e.q, on = isSel('duct', e.duct);
        const col = on ? 'var(--ink)' : bad || e.v > s.maxVelocity * 1.02 ? 'var(--fan)' : 'var(--duct)';
        return (
          <g key={i} data-k="duct" data-id={e.duct}>
            <path d={pth(e.poly)} fill={bad ? 'var(--sheet)' : 'var(--fill)'} stroke={col} strokeWidth={on ? 3 / k : lw} strokeDasharray={bad ? `${5 / k}` : e.flex ? `${2 / k} ${2 / k}` : undefined} data-flex={e.flex ? 1 : undefined} />
            <path d={`M${e.a.x} ${e.a.y}L${e.b.x} ${e.b.y}`} stroke="transparent" strokeWidth={22 / k} />
          </g>
        );
      })}
      {c.shapes.map((q, i) => (
        <path key={i} data-f={q.f} d={pth(q.p)} fill={q.f && sel?.kind === 'fitting' && sel.id === q.f ? 'var(--duct)' : 'var(--fit)'} stroke="var(--duct)" strokeWidth={lw} style={q.f ? { cursor: 'pointer' } : undefined} />
      ))}
      {c.risers.filter((v) => !v.boot).map((v, i) => (
        <g key={'r' + i} pointerEvents="none">
          <circle cx={v.x} cy={v.y} r={Math.max(v.s.w / 24, 6 / k)} fill="none" stroke="var(--ink)" strokeWidth={1.5 / k} />
          {(k >= 8 || isSel('duct', v.duct)) && <Label x={v.x + Math.max(v.s.w / 24, 1, 9 / k) + 5 / k} y={v.y + fs * 0.35} fs={fs} k={k} textAnchor="start">{(v.z1 > v.z0 ? 'Up ' : 'Down ') + feet(Math.abs(v.z1 - v.z0))}</Label>}
        </g>
      ))}
      {P.items.map((o) => {
        const h = isSel('item', o.id), off = o.type === 'out' && !c.N[key(o)]?.hit;
        const z = Math.max(o.type === 'unit' ? 5 : 2, (o.type === 'unit' ? 34 : 18) / k), col = o.type === 'fan' || off ? 'var(--fan)' : 'var(--duct)', q = z * 0.35;
        /* an outlet with a size typed in is drawn that size */
        const face = o.type === 'out' ? faceOf(o) : null;
        const w = face ? Math.max(face.w, 6 / k) : z, d = face ? Math.max(face.d, 6 / k) : z, edge = h ? 'var(--ink)' : col, thick = (h ? 4 : 2) / k;
        const reachW = Math.max(o.type === 'unit' ? housing(o).w : w, 12 / k), reachD = Math.max(o.type === 'unit' ? housing(o).d : d, 12 / k);
        /* the unit's arrow is inside its square; a fan's points away from it */
        const go = o.type === 'out' ? null : blows(P, o), turn = go ? (Math.atan2(go.y, go.x) * 180) / Math.PI : 0;
        /* a fan's openings, drawn as bars across the flow: inlet behind it, outlet in front */
        const ports = o.type === 'fan' && (go!.x || go!.y)
          ? ([['inlet', o.open, -1], ['outlet', o.out, 1]] as const).flatMap(([name, size, side]) => {
              const f = faceOf({ open: size });
              return f ? [{ name, len: Math.max(f.w, 8 / k), x: o.x + go!.x * side * z * 0.5, y: o.y + go!.y * side * z * 0.5 }] : [];
            })
          : [];
        return (
          <g key={o.id} data-k="item" data-id={o.id}>
            <rect x={o.x - reachW / 2 - 6 / k} y={o.y - reachD / 2 - 6 / k} width={reachW + 12 / k} height={reachD + 12 / k} fill="transparent" />
            {face?.round ? (
              <>
                <circle data-testid="face" cx={o.x} cy={o.y} r={w / 2} fill="var(--sheet)" stroke={edge} strokeWidth={thick} />
                <path d={`M${o.x - w * 0.354} ${o.y - w * 0.354}l${w * 0.707} ${w * 0.707}m0 ${-w * 0.707}l${-w * 0.707} ${w * 0.707}`} stroke={col} strokeWidth={lw} />
              </>
            ) : face ? (
              <>
                <rect data-testid="face" x={o.x - w / 2} y={o.y - d / 2} width={w} height={d} fill="var(--sheet)" stroke={edge} strokeWidth={thick} />
                <path d={`M${o.x - w / 2} ${o.y - d / 2}l${w} ${d}m0 ${-d}l${-w} ${d}`} stroke={col} strokeWidth={lw} />
              </>
            ) : o.type === 'damper' ? (
              <g data-testid="damper">
                <rect x={o.x - z / 2} y={o.y - z / 2} width={z} height={z} fill="var(--sheet)" stroke={h ? 'var(--ink)' : 'var(--fan)'} strokeWidth={thick} />
                <path d={`M${o.x - z / 2} ${o.y + z / 2}L${o.x + z / 2} ${o.y - z / 2}`} stroke="var(--fan)" strokeWidth={2 / k} />
                {k >= 5 && <Label x={o.x} y={o.y + fs * 0.35} fs={fs * 0.7} k={k}>FD</Label>}
              </g>
            ) : o.type === 'fan' ? (
              <>
                <circle cx={o.x} cy={o.y} r={z / 2} fill="var(--sheet)" stroke={col} strokeWidth={(h ? 4 : 2) / k} />
                {(go!.x || go!.y) ? (
                  <path data-testid="flow" d={`M${o.x + z * 0.6} ${o.y}h${z * 0.8}m${-z * 0.3} ${-z * 0.3}l${z * 0.3} ${z * 0.3}l${-z * 0.3} ${z * 0.3}`} fill="none" stroke={col} strokeWidth={2.5 / k} transform={`rotate(${turn} ${o.x} ${o.y})`} />
                ) : <circle data-testid="flow" cx={o.x} cy={o.y} r={z * 0.7} fill="none" stroke={col} strokeWidth={lw} strokeDasharray={`${4 / k}`} />}
                {ports.map((q) => <rect key={q.name} data-testid={q.name} x={q.x - 2.5 / k} y={q.y - q.len / 2} width={5 / k} height={q.len} fill={q.name === 'inlet' ? 'var(--sheet)' : col} stroke={col} strokeWidth={lw} transform={`rotate(${turn} ${q.x} ${q.y})`} />)}
                {[0, 120, 240].map((a) => <path key={a} d={`M${o.x} ${o.y}q${q} ${-q * 0.2} ${q * 0.5} ${-q}q${-q * 0.7} 0 ${-q * 0.5} ${q}`} fill={col} transform={`rotate(${a} ${o.x} ${o.y})`} />)}
              </>
            ) : (
              <>
                {o.type === 'unit'
                  ? <rect data-testid="housing" x={o.x - housing(o).w / 2} y={o.y - housing(o).d / 2} width={housing(o).w} height={housing(o).d} fill="var(--duct)" stroke={h ? 'var(--ink)' : col} strokeWidth={(h ? 4 : 2) / k} />
                  : <rect x={o.x - z / 2} y={o.y - z / 2} width={z} height={z} fill="var(--sheet)" stroke={h ? 'var(--ink)' : col} strokeWidth={(h ? 4 : 2) / k} />}
                {o.type === 'out'
                  ? <path d={`M${o.x - z / 2} ${o.y - z / 2}l${z} ${z}m0 ${-z}l${-z} ${z}`} stroke={col} strokeWidth={lw} />
                  : <path data-testid="flow" transform={`rotate(${turn} ${o.x} ${o.y})`} d={`M${o.x - z * 0.25} ${o.y}h${z * 0.45}m${-z * 0.18} ${-z * 0.18}l${z * 0.18} ${z * 0.18}l${-z * 0.18} ${z * 0.18}`} fill="none" stroke="var(--on)" strokeWidth={2.5 / k} />}
              </>
            )}
          </g>
        );
      })}
      {P.items.filter((i) => i.type === 'unit').map((i) => {
        const b = dustBin(i, i.z ?? c.E.find((e) => e.from.x === i.x && e.from.y === i.y)?.z ?? s.ductElevation, P);
        return b && (
          <g key={'bin' + i.id} data-testid="bin" pointerEvents="none">
            {b.apart && <path d={`M${i.x} ${i.y}L${b.x} ${b.y}`} stroke="var(--mut)" strokeWidth={1 / k} strokeDasharray={`${3 / k}`} />}
            <circle cx={b.x} cy={b.y} r={b.d / 2} fill={b.under ? 'none' : 'var(--sheet)'} stroke={b.clear ? (b.under ? 'var(--on)' : 'var(--duct)') : 'var(--fan)'} strokeWidth={lw} strokeDasharray={b.under ? `${4 / k}` : undefined} />
            {!b.under && <Label x={b.x} y={b.y + b.d / 2 + fs * 1.2} fs={fs} k={k}>Bin</Label>}
          </g>
        );
      })}
      {c.louvers.map((l, i) => {
        /* air in or out at the wall: the arrow points the way it goes */
        const inward = { x: l.n.x <= 0.5 ? 1 : l.n.x >= s.length - 0.5 ? -1 : 0, y: l.n.y <= 0.5 ? 1 : l.n.y >= s.width - 0.5 ? -1 : 0 };
        const g = l.flow === 'in' ? inward : { x: -inward.x, y: -inward.y }, a = Math.atan2(g.y, g.x) * (180 / Math.PI), z = Math.max(1.5, 16 / k);
        return <path key={'lv' + i} data-testid="louver-flow" pointerEvents="none" transform={`rotate(${a} ${l.n.x} ${l.n.y})`} d={`M${l.n.x - z / 2} ${l.n.y}h${z}m${-z * 0.35} ${-z * 0.35}l${z * 0.35} ${z * 0.35}l${-z * 0.35} ${z * 0.35}`} fill="none" stroke="var(--on)" strokeWidth={2.5 / k} />;
      })}
      {P.items.filter((i) => i.type === 'out' && i.face && i.face !== 'end').map((i) => {
        const e = c.E.find((x) => x.end.x === i.x && x.end.y === i.y), u = e ? { x: e.end.x - e.from.x, y: e.end.y - e.from.y } : { x: 1, y: 0 }, n = Math.hypot(u.x, u.y) || 1;
        const v = i.face === 'left' ? { x: u.y / n, y: -u.x / n } : i.face === 'right' ? { x: -u.y / n, y: u.x / n } : null, z = Math.max(1.5, 16 / k);
        if (!v) return <Label key={'face' + i.id} x={i.x} y={i.y - Math.max(1, 12 / k)} fs={fs * 0.8} k={k}>{i.face === 'up' ? 'Blows up' : 'Blows down'}</Label>;
        const a = Math.atan2(v.y, v.x) * (180 / Math.PI);
        return <path key={'face' + i.id} data-testid="face-way" pointerEvents="none" transform={`rotate(${a} ${i.x} ${i.y})`} d={`M${i.x} ${i.y}h${z}m${-z * 0.35} ${-z * 0.35}l${z * 0.35} ${z * 0.35}l${-z * 0.35} ${z * 0.35}`} fill="none" stroke="var(--on)" strokeWidth={2.5 / k} />;
      })}
      {P.extraFittings.filter((q) => q.at).map((q) => {
        /* a fitting made in Fittings, shown where it was put: its size across, its name beside it */
        const a = q.at!, across = (q.par.D ?? q.par.W ?? q.par.A ?? 12) / 12, long = (q.par.L ?? q.par.H ?? q.par.D ?? 12) / 12, on = isSel('extra', q.id);
        return (
          <g key={q.id} data-k="extra" data-id={q.id} data-testid="placed-fit" transform={`rotate(${a.turn ?? 0} ${a.x} ${a.y})`}>
            <rect x={a.x - long / 2} y={a.y - across / 2} width={Math.max(long, 6 / k)} height={Math.max(across, 6 / k)} fill="var(--fit)" stroke={on ? 'var(--ink)' : 'var(--duct)'} strokeWidth={(on ? 3 : 1.5) / k} />
            <Label x={a.x} y={a.y - across / 2 - fs * 0.5} fs={fs * 0.85} k={k}>{q.name || 'Fitting'}</Label>
          </g>
        );
      })}
      {showJoins && k >= 5 && (() => {
        /* words already on the plan near machines and units, so a connection never lands on them */
        const w = (t: string, f = fs) => (t.length * f * 0.56) / 2, taken = P.items.flatMap((o) => [
          { x: o.x, y: o.y - 1.2 * fs, w: w(o.name || ' '), h: fs }, { x: o.x, y: o.y + 1.5 * fs, w: w('0,000 CFM'), h: fs },
        ]);
        return joinSpots(P, c, false).map((q, i) => {
          const f = fs * 0.85, y = q.y - Math.max(0.9, 14 / k), box = { x: q.x, y, w: w(q.text, f), h: f };
          if (taken.some((t) => Math.abs(t.x - box.x) < t.w + box.w && Math.abs(t.y - box.y) < (t.h + box.h) / 2 + f * 0.2)) return null;
          taken.push(box);
          return <g key={'j' + i} data-testid="join" pointerEvents="none"><Label x={q.x} y={y} fs={f} k={k}>{q.text}</Label></g>;
        });
      })()}
      {P.rooms.map((r) => <Label key={r.id} x={r.x + 7 / k} y={r.y + fs * 1.4} fs={fs} k={k} textAnchor="start">{r.name || `Room ${feet(r.w)} × ${feet(r.h)}`}</Label>)}
      {c.E.map((e, i) => {
        const vert = e.a.x === e.b.x, w = Math.max(e.s.w / 12, 5 / k), o = w / 2 + fs * 0.45, { x, y } = e.mid;
        const text = e.second ? `${e.s.t} ${sideNames(s.system === 'dust')[1].toLowerCase()}` : e.s.t;
        if (e.net * k <= text.length * 7 + 22) return null;
        return vert
          ? <Label key={i} x={x + o + fs * 0.75} y={y} fs={fs} k={k} transform={`rotate(-90 ${x + o + fs * 0.75} ${y})`}>{text}</Label>
          : <Label key={i} x={x} y={y - o} fs={fs} k={k}>{text}</Label>;
      })}
      {P.items.map((o) => {
        const z = (o.type === 'out' ? faceOf(o)?.d : undefined) ?? (o.type === 'unit' ? Math.max(housing(o).d, 34 / k) : Math.max(2, 18 / k));
        /* keep the words clear of a fan's arrow */
        const way = o.type === 'fan' ? blows(P, o).y : 0, under = way > 0 ? z * 0.95 : 0, over = way < 0 ? z * 0.95 : 0;
        return (
          <g key={o.id}>
            {o.type !== 'damper' && (k >= 8 || o.type !== 'out' || isSel('item', o.id)) && <Label x={o.x} y={o.y + z / 2 + under + fs * 1.25} fs={fs} k={k}>{whole(o.cfm) + ' CFM'}</Label>}
            {o.name && <Label x={o.x} y={o.y - z / 2 - over - fs * 0.5} fs={fs} k={k}>{o.name}</Label>}
          </g>
        );
      })}
      {P.rooms.filter((r) => isSel('room', r.id)).flatMap((r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, y], i) => (
        <rect key={r.id + i} data-c={i} x={x - 7 / k} y={y - 7 / k} width={14 / k} height={14 / k} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={2.5 / k} />
      )))}
      {selDuct && ductEnds(selDuct).map((p, i) => <circle key={i} data-h={i} cx={p.x} cy={p.y} r={9 / k} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={3 / k} />)}
    </>
  );
});

function Ghost({ project, draw, k, fs }: { project: Project; draw: Draw; k: number; fs: number }) {
  const { a, to } = draw;
  if (draw.kind === 'room') {
    const x = Math.min(a.x, to.x), y = Math.min(a.y, to.y), w = Math.abs(a.x - to.x), h = Math.abs(a.y - to.y);
    return (
      <g pointerEvents="none">
        <rect x={x} y={y} width={w} height={h} fill="none" stroke="var(--duct)" strokeWidth={3 / k} />
        <Label x={x + w / 2} y={y + h / 2} fs={fs} k={k}>{feet(w) + ' × ' + feet(h)}</Label>
      </g>
    );
  }
  const measuring = draw.kind === 'measure' || draw.kind === 'scale';
  const segs = draw.kind === 'duct' ? newRun(project, a, to) : [{ x1: a.x, y1: a.y, x2: to.x, y2: to.y }];
  return (
    <g pointerEvents="none">
      <circle cx={a.x} cy={a.y} r={5 / k} fill="var(--duct)" />
      {segs.map((d, i) => (
        <g key={i}>
          <path d={`M${d.x1} ${d.y1}L${d.x2} ${d.y2}`} stroke="var(--duct)" strokeOpacity={0.6} strokeWidth={(measuring ? 2 : 8) / k} strokeLinecap="round" />
          <Label x={(d.x1 + d.x2) / 2} y={(d.y1 + d.y2) / 2 - fs * 0.7} fs={fs} k={k}>{draw.kind === 'scale' ? '' : feet(Math.hypot(d.x2 - d.x1, d.y2 - d.y1))}</Label>
        </g>
      ))}
    </g>
  );
}
