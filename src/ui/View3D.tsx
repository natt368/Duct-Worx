/* The 3D view. Same project and selection as the plan. Drawn with three.js, nothing fetched from outside. */
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blows, calc, faceOf } from '../core/calc';
import { whole } from '../core/format';
import { solids, type Part } from '../core/solid';
import type { Item } from '../core/types';
import { looking, useStore, type Selection } from '../state/store';
import { BottomStrip, TopStrip, Zoom } from './Overlay';

type Preset = 'corner' | 'top' | 'front' | 'side';
/* plan (x, y, height) to three.js, where y is up */
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, z, y);

function colours(dark: boolean) {
  return dark
    ? { bg: '#0e1216', floor: '#1c242b', grid: '#38434d', wall: '#a5b1bc', room: '#8fa0b0', duct: '#6fa3ff', fit: '#3a62ab', bad: '#ff8d73', fan: '#ff8d73', ink: '#eef2f5', sel: '#ffd23f' }
    : { bg: '#eef0f2', floor: '#ffffff', grid: '#dfe3e7', wall: '#55606b', room: '#7b8894', duct: '#6f9be8', fit: '#1550b8', bad: '#b3341c', fan: '#b3341c', ink: '#14191f', sel: '#f08a00' };
}
type Colours = ReturnType<typeof colours>;

function useDark() {
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)'), f = () => setDark(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return dark;
}

/** A label tied to a point in the building. Higher rank wins when two would overlap. */
interface Tag { key: string; text: string; at: THREE.Vector3; rank: number }

/** Keeps the labels over their parts as the view turns, and hides any that would cover a more important one. */
function PlaceTags({ tags, layer, insets }: { tags: Tag[]; layer: RefObject<HTMLDivElement | null>; insets: Insets }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => { invalidate(); void document.fonts?.ready.then(() => invalidate()); }, [tags, invalidate]);
  useFrame(({ camera, size }) => {
    const els = [...(layer.current?.children ?? [])] as HTMLElement[], [top, bottom] = insets();
    if (els.length !== tags.length) return;
    camera.updateMatrixWorld();
    const wide = els.map((e) => e.offsetWidth), used: [number, number, number, number][] = [], q = new THREE.Vector3();
    tags.forEach((t, i) => {
      q.copy(t.at).project(camera);
      const w = wide[i], x = ((q.x + 1) / 2) * size.width - w / 2, y = ((1 - q.y) / 2) * size.height - 18;
      const free = q.z < 1 && x > 2 && x + w < size.width - 2 && y > top && y + 18 < size.height - bottom
        && !used.some((u) => x < u[2] + 4 && x + w > u[0] - 4 && y < u[3] && y + 18 > u[1]);
      if (free) { used.push([x, y, x + w, y + 18]); els[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; }
      els[i].style.visibility = free ? 'visible' : 'hidden';
    });
  });
  return null;
}

const pick = (sel: Selection) => (e: ThreeEvent<MouseEvent>) => {
  if (e.delta > 4) return; /* that was a drag to orbit */
  /* rooms are see-through: a duct or outlet inside or behind one is what was meant */
  if (sel?.kind === 'room' && e.intersections.some((i) => !i.eventObject.userData.room)) return;
  e.stopPropagation();
  useStore.setState({ sel });
};

function PartMesh({ part, c, selected }: { part: Part; c: Colours; selected: boolean }) {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry(), a: number[] = [];
    for (let i = 0; i < part.positions.length; i += 3) a.push(part.positions[i], part.positions[i + 2], part.positions[i + 1]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    g.setIndex(part.index);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    g.dispose();
    return flat;
  }, [part]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} onClick={pick(part.kind === 'duct' ? { kind: 'duct', id: part.id } : { kind: 'fitting', id: part.id })}>
      <meshLambertMaterial color={selected ? c.sel : c[part.look]} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Box({ x, y, z, w, d, h, color, opacity = 1, sel, edges = true }: { x: number; y: number; z: number; w: number; d: number; h: number; color: string; opacity?: number; sel?: Selection; edges?: boolean }) {
  const geo = useMemo(() => new THREE.BoxGeometry(w, h, d), [w, h, d]);
  const line = useMemo(() => new THREE.EdgesGeometry(geo), [geo]);
  useEffect(() => () => { geo.dispose(); line.dispose(); }, [geo, line]);
  return (
    <group position={v3(x + w / 2, y + d / 2, z + h / 2)}>
      <mesh geometry={geo} userData={{ room: sel?.kind === 'room' }} onClick={sel ? pick(sel) : undefined} raycast={sel ? undefined : () => null}>
        <meshLambertMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
      </mesh>
      {edges && <lineSegments geometry={line} raycast={() => null}><lineBasicMaterial color={color} /></lineSegments>}
    </group>
  );
}

/** Pixels covered by the strips at the top and bottom of the drawing. */
type Insets = () => [top: number, bottom: number];
interface Controls { zoom(factor: number): void; fit(): void }
interface Look { preset: Preset | null; at?: number[]; target?: number[] }
const DIRECTION: Record<Preset, THREE.Vector3> = { corner: v3(0.55, 0.75, 0.6), top: v3(0, 0.001, 1), front: v3(0, 1, 0.02), side: v3(1, 0, 0.02) };

/** Orbit, pan and zoom, plus the preset views. */
function Rig({ id, look, building, insets, api, onFree, onLost }: {
  id: string; look: Look & { n: number }; building: [number, number, number]; insets: Insets; api: RefObject<Controls | null>; onFree: () => void; onLost: () => void;
}) {
  const { gl, invalidate, size } = useThree(), camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const focus = useStore((s) => s.focus);
  const controls = useRef<OrbitControls | null>(null);
  const [L, W, H] = building;

  useEffect(() => {
    const el = gl.domElement, o = new OrbitControls(camera, el), lost = (e: Event) => { e.preventDefault(); onLost(); };
    o.screenSpacePanning = true;
    o.minDistance = 4;
    o.maxPolarAngle = Math.PI / 2;
    const box = el.closest<HTMLElement>('.plan');
    if (box) { o.keyPanSpeed = 30; o.listenToKeyEvents(box); }
    const changed = () => { looking.solid[id] = { ...(looking.solid[id] as Look), at: camera.position.toArray(), target: o.target.toArray() }; invalidate(); };
    o.addEventListener('change', changed);
    o.addEventListener('start', onFree);
    el.addEventListener('webglcontextlost', lost);
    controls.current = o;
    return () => { o.dispose(); el.removeEventListener('webglcontextlost', lost); };
  }, [camera, gl, invalidate, id]);

  /** Moves straight back along `dir` until the whole building fits between the strips. */
  const frame = (dir: THREE.Vector3) => {
    const o = controls.current!, [top, bottom] = insets(), ty = Math.tan((camera.fov * Math.PI) / 360), tx = (ty * size.width) / size.height;
    const useY = ty * Math.max(0.3, (size.height - top - bottom) / size.height), useX = tx * Math.max(0.5, (size.width - 24) / size.width);
    const f = dir.clone().normalize().negate(), r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(r, f);
    const pts = [-2.5, L + 2.5].flatMap((x) => [-1, W + 1].flatMap((y) => [0, H + 1].map((z) => v3(x, y, z))));
    const far = (axis: THREE.Vector3, sign: number, t: number) => Math.max(...pts.map((p) => sign * p.dot(axis) - t * p.dot(f)));
    const [r1, r0, u1, u0] = [far(r, 1, useX), far(r, -1, useX), far(u, 1, useY), far(u, -1, useY)];
    const back = Math.min(-(r1 + r0) / (2 * useX), -(u1 + u0) / (2 * useY));
    camera.position.copy(r).multiplyScalar((r1 - r0) / 2).addScaledVector(u, (u1 - u0) / 2).addScaledVector(f, back);
    /* turn about the middle of the building */
    const depth = v3(L / 2, W / 2, H / 2).sub(camera.position).dot(f);
    o.target.copy(camera.position).addScaledVector(f, depth);
    o.update();
  };

  useEffect(() => {
    const o = controls.current!, [top, bottom] = insets();
    camera.near = 0.5;
    camera.far = Math.hypot(L, W, H) * 12 + 500;
    o.maxDistance = camera.far * 0.8;
    /* the middle of the picture is the middle of the clear space between the strips */
    camera.setViewOffset(size.width, size.height, 0, (bottom - top) / 2, size.width, size.height);
    if (look.preset) frame(DIRECTION[look.preset]);
    else if (look.at && look.target) { camera.position.fromArray(look.at); o.target.fromArray(look.target); o.update(); }
    invalidate();
  }, [look.preset, look.n, L, W, H, size.width, size.height, id]);

  /* "to check" list: go to the part */
  useEffect(() => {
    if (!focus) return;
    const o = controls.current!, to = v3(focus.x, focus.y, H * 0.7), away = camera.position.clone().sub(o.target);
    onFree();
    o.target.copy(to);
    camera.position.copy(to).add(away.setLength(Math.min(away.length(), 60)));
    o.update();
    useStore.setState({ focus: null });
  }, [focus]);

  api.current = {
    zoom: (factor) => { const o = controls.current!; onFree(); camera.position.sub(o.target).divideScalar(factor).add(o.target); o.update(); },
    fit: () => frame(camera.position.clone().sub(controls.current!.target)),
  };
  return null;
}

const SHOW = [['walls', 'Walls'], ['rooms', 'Rooms'], ['labels', 'Labels'], ['arrows', 'Airflow']] as const;

/* a flow arrow 1 ft long pointing up, centred: a thin shaft and a head. Scaled to the length wanted. */
const ARROW = mergeGeometries([
  new THREE.CylinderGeometry(0.055, 0.055, 0.64, 8).translate(0, -0.18, 0),
  new THREE.ConeGeometry(0.18, 0.36, 12).translate(0, 0.32, 0),
]);
function Arrow({ at, to, length, color }: { at: THREE.Vector3; to: THREE.Vector3; length: number; color: string }) {
  return (
    <mesh geometry={ARROW} position={at} scale={length} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to)} raycast={() => null}>
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

/* kept while the page is open, so switching views does not turn things back on */
let shown = { walls: true, rooms: true, labels: true, arrows: true };

export default function View3D({ onLost }: { onLost: () => void }) {
  const project = useStore((s) => s.project)!;
  const sel = useStore((s) => s.sel);
  const c = useMemo(() => calc(project), [project]);
  const parts = useMemo(() => solids(project, c), [project, c]);
  const col = colours(useDark());
  const [view, setView] = useState<Look & { n: number }>(() => ({ preset: 'corner', ...(looking.solid[project.id] as Look | undefined), n: 0 }));
  const turnTo = (preset: Preset | null) => { looking.solid[project.id] = { preset }; setView((v) => ({ preset, n: v.n + 1 })); };
  /* once you turn it yourself, no preset is lit and nothing moves the view but you */
  const free = () => { const l = looking.solid[project.id] as Look | undefined; if (l?.preset === null) return; looking.solid[project.id] = { ...l, preset: null }; setView((v) => ({ ...v, preset: null, at: undefined })); };
  const [show, setShow] = useState(shown);
  const layer = useRef<HTMLDivElement>(null), above = useRef<HTMLDivElement>(null), below = useRef<HTMLDivElement>(null), api = useRef<Controls>(null);
  const insets: Insets = () => [(above.current?.offsetHeight ?? 24) + 10, (below.current?.offsetHeight ?? 36) + 16];
  const s = project.settings, L = s.length, W = s.width, H = s.wallHeight;
  const grid = useMemo(() => {
    const pts: THREE.Vector3[] = [], step = Math.max(L, W) > 200 ? 10 : 5;
    for (let x = 0; x <= L; x += step) pts.push(v3(x, 0, 0.02), v3(x, W, 0.02));
    for (let y = 0; y <= W; y += step) pts.push(v3(0, y, 0.02), v3(L, y, 0.02));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [L, W]);
  useEffect(() => () => grid.dispose(), [grid]);
  const isSel = (kind: string, id: string) => sel?.kind === kind && sel.id === id;
  const heightOf = (i: Item) => i.z ?? c.E.find((e) => (e.a.x === i.x && e.a.y === i.y) || (e.b.x === i.x && e.b.y === i.y))?.z ?? (i.type === 'fan' ? H - 2 : s.ductElevation);
  const tags = useMemo(() => {
    if (!show.labels) return [];
    const out: Tag[] = [], sized = new Set<string>(), mine = (kind: string, id: string) => (sel?.kind === kind && sel.id === id ? 1000 : 0);
    c.E.forEach((e, i) => {
      /* one size label per duct and size, so long runs do not repeat themselves */
      const k = e.duct + e.s.t;
      if (sized.has(k) || e.net < 2) return;
      sized.add(k);
      out.push({ key: 's' + i, text: e.s.t, at: v3(e.mid.x, e.mid.y, e.z + (e.s.h ?? e.s.w) / 24 + 0.3), rank: e.s.de + mine('duct', e.duct) });
    });
    for (const i of project.items) {
      const own = mine('item', i.id);
      if (i.type !== 'out' || own) out.push({ key: i.id, text: `${i.name ? i.name + ' ' : ''}${whole(i.cfm)} CFM`, at: v3(i.x, i.y, heightOf(i) + (i.type === 'unit' ? 2.2 : 0.8)), rank: 200 + own });
    }
    if (show.rooms) for (const r of project.rooms) if (r.name) out.push({ key: r.id, text: r.name, at: v3(r.x + r.w / 2, r.y + r.h / 2, 0.2), rank: 100 + mine('room', r.id) });
    return out.sort((a, b) => b.rank - a.rank);
  }, [project, c, sel, show.labels, show.rooms]);

  return (
    <div className="fill view3d" data-testid="view3d" onPointerDown={(e) => { (document.activeElement as HTMLElement | null)?.blur?.(); e.currentTarget.closest<HTMLElement>('.plan')?.focus({ preventScroll: true }); }}>
      <Canvas flat frameloop="demand" camera={{ fov: 30 }} gl={{ antialias: true, preserveDrawingBuffer: true }} dpr={[1, 2]} onPointerMissed={() => useStore.setState({ sel: null })}>
        <color attach="background" args={[col.bg]} />
        <ambientLight intensity={1.5} />
        <directionalLight position={[L, H * 6, W * 1.5]} intensity={1.6} />
        <directionalLight position={[-L, H * 3, -W]} intensity={0.6} />
        <Rig id={project.id} look={view} building={[L, W, H]} insets={insets} api={api} onFree={free} onLost={onLost} />
        <PlaceTags tags={tags} layer={layer} insets={insets} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={v3(L / 2, W / 2, 0)} raycast={() => null}>
          <planeGeometry args={[L, W]} />
          <meshBasicMaterial color={col.floor} side={THREE.DoubleSide} />
        </mesh>
        <lineSegments geometry={grid} raycast={() => null}><lineBasicMaterial color={col.grid} /></lineSegments>
        {show.walls && ([[0, -0.3, L, 0.3], [0, W, L, 0.3], [-0.3, 0, 0.3, W], [L, 0, 0.3, W]] as const).map(([x, y, w, d], i) => (
          <Box key={i} x={x} y={y} z={0} w={w} d={d} h={H} color={col.wall} opacity={0.08} edges={false} />
        ))}
        {show.walls && <Box x={0} y={0} z={0} w={L} d={W} h={H} color={col.wall} opacity={0} />}
        {show.walls && project.openings.map((o) => (
          <Box key={o.id} x={o.vertical ? o.x - 0.4 : o.x - o.width / 2} y={o.vertical ? o.y - o.width / 2 : o.y - 0.4} z={0} w={o.vertical ? 0.8 : o.width} d={o.vertical ? o.width : 0.8} h={Math.min(H, 8)}
            color={isSel('opening', o.id) ? col.sel : col.ink} opacity={0.3} sel={{ kind: 'opening', id: o.id }} />
        ))}
        {show.rooms && project.rooms.map((r) => (
          <Box key={r.id} x={r.x} y={r.y} z={0} w={r.w} d={r.h} h={r.ceiling ?? H} color={isSel('room', r.id) ? col.sel : col.room} opacity={0.1} sel={{ kind: 'room', id: r.id }} />
        ))}
        {parts.map((p, i) => <PartMesh key={i} part={p} c={col} selected={sel?.kind === p.kind && sel.id === p.id} />)}
        {project.items.map((i) => {
          const on = isSel('item', i.id), pickIt: Selection = { kind: 'item', id: i.id };
          const z = heightOf(i);
          if (i.type === 'unit') return <Box key={i.id} x={i.x - 2.5} y={i.y - 2.5} z={Math.max(0, z - 2)} w={5} d={5} h={4} color={on ? col.sel : col.fit} sel={pickIt} />;
          const face = i.type === 'out' ? faceOf(i) : null, fw = face?.w ?? 1.6, fd = face?.d ?? 1.6;
          if (i.type === 'out') return <Box key={i.id} x={i.x - fw / 2} y={i.y - fd / 2} z={z - 0.15} w={fw} d={fd} h={0.3} color={on ? col.sel : c.N[i.x + ',' + i.y]?.hit ? col.ink : col.bad} sel={pickIt} />;
          /* the openings stand just proud of the housing: inlet on the back face, outlet on the front */
          const way = blows(project, i), roof = !way.x && !way.y;
          return (
            <group key={i.id}>
              <Box x={i.x - 1.2} y={i.y - 1.2} z={z - 0.5} w={2.4} d={2.4} h={1} color={on ? col.sel : col.fan} sel={pickIt} />
              {([[i.open, -1], [i.out, 1]] as const).map(([size, side]) => {
                const f = faceOf({ open: size });
                if (!f) return null;
                if (roof) return <Box key={side} x={i.x - f.w / 2} y={i.y - f.d / 2} z={side > 0 ? z + 0.5 : z - 0.65} w={f.w} d={f.d} h={0.15} color={col.ink} sel={pickIt} />;
                const cx = i.x + way.x * side * 1.28, cy = i.y + way.y * side * 1.28, wx = way.x ? 0.15 : f.w, wy = way.x ? f.w : 0.15;
                return <Box key={side} x={cx - wx / 2} y={cy - wy / 2} z={z - f.d / 2} w={wx} d={wy} h={f.d} color={col.ink} sel={pickIt} />;
              })}
            </group>
          );
        })}
        {/* which way each unit and fan blows: above the unit, beside the fan */}
        {show.arrows && project.items.filter((i) => i.type !== 'out').map((i) => {
          const way = blows(project, i), roof = !way.x && !way.y, unit = i.type === 'unit', out = unit ? (project.settings.system === 'dust' ? -4 : 4) : 2.4;
          const at = v3(i.x + way.x * out, i.y + way.y * out, heightOf(i) + (roof ? 2 : unit ? 2.8 : 0));
          return <Arrow key={'flow' + i.id} at={at} to={roof ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(way.x, 0, way.y)} length={3.6} color={unit ? col.ink : col.fan} />;
        })}
        {show.arrows && c.E.filter((e) => e.used && e.q && e.net > 3).map((e, i) => {
          const d = new THREE.Vector3(Math.sign(e.end.x - e.from.x), 0, Math.sign(e.end.y - e.from.y));
          /* past the middle, clear of the size label */
          const on = e.net * 0.28, at = v3(e.mid.x + d.x * on, e.mid.y + d.z * on, e.z + (e.s.h ?? e.s.w) / 24 + 0.55);
          return <Arrow key={i} at={at} to={project.settings.system === 'dust' ? d.clone().negate() : d} length={2.6} color={col.ink} />;
        })}
      </Canvas>
      <div className="tags" ref={layer} aria-hidden="true">{tags.map((g) => <span key={g.key}>{g.text}</span>)}</div>
      <TopStrip ref={above} hint="Drag to turn. Right-drag or two fingers to move. Scroll or pinch to zoom. Tap a part to change it." />
      <BottomStrip ref={below}>
        <div className="group" role="group" aria-label="View from">
          {(['corner', 'top', 'front', 'side'] as const).map((p) => <button key={p} aria-pressed={view.preset === p} onClick={() => turnTo(p)}>{p[0].toUpperCase() + p.slice(1)}</button>)}
        </div>
        <div className="group show" role="group" aria-label="Show">
          {SHOW.map(([k, label]) => <button key={k} className="tick" aria-pressed={show[k]} title={`${show[k] ? 'Hide' : 'Show'} ${label.toLowerCase()}`} onClick={() => { shown = { ...show, [k]: !show[k] }; setShow(shown); }}>{label}</button>)}
        </div>
        <Zoom zoom={(f) => api.current?.zoom(f)} fit={() => api.current?.fit()} />
      </BottomStrip>
    </div>
  );
}
