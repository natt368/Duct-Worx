/* The 3D view. Same project and selection as the plan. Drawn with three.js, nothing fetched from outside. */
import { calcOf } from './calcOf';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blows, faceOf, heading } from '../core/calc';
import { addDucts, addOpening, connect, inBuilding, move, quant, newRun, placeItem, snapPoint, straighten } from '../core/edit';
import { inInches, unitLabel, feet, whole } from '../core/format';
import { SnapToggle } from './SnapToggle';
import { OpeningPick } from './OpeningPick';
import { DrawSide, drawHeight, sideNames } from './DrawSide';
import { solids, type Part } from '../core/solid';
import { dustBin, housing, newId, openingRise, type Item, type Project } from '../core/types';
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

let drawingNow = false;
/* when a tool last used a tap: the click that follows it must not also pick, or unpick */
let toolTap = 0;
const usedByTool = () => drawingNow || performance.now() - toolTap < 400;
const pick = (sel: Selection) => (e: ThreeEvent<MouseEvent>) => {
  if (e.delta > 4 || usedByTool()) return; /* that was a drag to orbit */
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
    <mesh geometry={geo} userData={part.kind === 'duct' ? { sel: { kind: 'duct', id: part.id } } : {}} onClick={pick(part.kind === 'duct' ? { kind: 'duct', id: part.id } : { kind: 'fitting', id: part.id })}>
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
      <mesh geometry={geo} userData={{ room: sel?.kind === 'room', sel }} onClick={sel ? pick(sel) : undefined} raycast={sel ? undefined : () => null}>
        <meshLambertMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
      </mesh>
      {edges && <lineSegments geometry={line} raycast={() => null}><lineBasicMaterial color={color} /></lineSegments>}
    </group>
  );
}

/** A round dust bin or drum standing on the floor. */
function Drum({ x, y, d, h, color, sel }: { x: number; y: number; d: number; h: number; color: string; sel: Selection }) {
  const geo = useMemo(() => new THREE.CylinderGeometry(d / 2, d / 2, h, 28), [d, h]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} position={v3(x, y, h / 2)} userData={{ sel }} onClick={pick(sel)}><meshLambertMaterial color={color} /></mesh>;
}

/** Pixels covered by the strips at the top and bottom of the drawing. */
type Insets = () => [top: number, bottom: number];
interface Controls { zoom(factor: number): void; fit(): void; hold(on: boolean): void }
interface Look { preset: Preset | null; at?: number[]; target?: number[] }
const DIRECTION: Record<Preset, THREE.Vector3> = { corner: v3(0.55, 0.75, 0.6), top: v3(0, 0.001, 1), front: v3(0, 1, 0.02), side: v3(1, 0, 0.02) };

/** Orbit, pan and zoom, plus the preset views. */
function Rig({ id, look, building, insets, strip, api, onFree, onLost }: {
  id: string; look: Look & { n: number }; building: [number, number, number]; insets: Insets; strip: string; api: RefObject<Controls | null>; onFree: () => void; onLost: () => void;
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

  /* the middle of the picture is the middle of the clear space between the strips. Set when the strips change, never by a press */
  useEffect(() => {
    const [top, bottom] = insets();
    camera.setViewOffset(size.width, size.height, 0, (bottom - top) / 2, size.width, size.height);
    invalidate();
  }, [size.width, size.height, strip, id]);

  useEffect(() => {
    const o = controls.current!;
    camera.near = 0.5;
    camera.far = Math.hypot(L, W, H) * 12 + 500;
    o.maxDistance = camera.far * 0.8;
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
    hold: (on) => { controls.current!.enabled = !on; },
    zoom: (factor) => { const o = controls.current!; onFree(); camera.position.sub(o.target).divideScalar(factor).add(o.target); o.update(); },
    fit: () => frame(camera.position.clone().sub(controls.current!.target)),
  };
  return null;
}

type Surface = 'height' | 'floor' | 'ceiling' | 'walls';
export interface Spot { x: number; y: number; z: number; on?: 'item' | 'duct' | 'run'; duct?: string }
type Grabbed = NonNullable<Exclude<Selection, { kind: 'fitting' }>>;
interface Aim {
  at(px: number, py: number): Spot | null;
  /** the inside face of a wall under the pointer */
  wall(px: number, py: number): Spot | null;
  /** the thing under the pointer that can be picked up, and where it was touched */
  under(px: number, py: number): { sel: Grabbed; y: number } | null;
  /** where the pointer is at a given height */
  level(px: number, py: number, z: number): { x: number; y: number } | null;
}

/** Turns a tap on the picture into a point in the building: an existing connection if one is under the finger, else the chosen surface. */
function Aimer({ aim, surface, height, size, targets, units, runs }: { aim: RefObject<Aim | null>; surface: Surface; height: number; size: [number, number, number]; targets: Spot[]; units: Spot[]; runs: [Spot, Spot, string][] }) {
  const camera = useThree((s) => s.camera), gl = useThree((s) => s.gl), view = useThree((s) => s.size), scene = useThree((s) => s.scene), project0 = useStore((s) => s.project)!;
  const [L, W, H] = size;
  const from = (px: number, py: number) => {
    const box = gl.domElement.getBoundingClientRect(), x = px - box.left, y = py - box.top;
    camera.updateMatrixWorld();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / view.width) * 2 - 1, 1 - (y / view.height) * 2), camera);
    return ray;
  };
  /* only the inside face of a wall counts, so the near walls do not get in the way */
  const wallHit = (ray: THREE.Raycaster): Spot | null => {
    const walls: [THREE.Vector3, THREE.Vector3][] = [[v3(1, 0, 0), v3(0, 0, 0)], [v3(-1, 0, 0), v3(L, 0, 0)], [v3(0, 1, 0), v3(0, 0, 0)], [v3(0, -1, 0), v3(0, W, 0)]];
    let found: { s: Spot; d: number } | null = null;
    for (const [normal, through] of walls) {
      if (ray.ray.direction.dot(normal) >= 0) continue;
      const q = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, through), new THREE.Vector3());
      if (!q || q.x < -0.1 || q.x > L + 0.1 || q.z < -0.1 || q.z > W + 0.1 || q.y < 0 || q.y > H) continue;
      const d = q.distanceTo(ray.ray.origin);
      if (!found || d < found.d) found = { s: { x: q.x, y: q.z, z: Math.round(Math.max(0.5, q.y) * 2) / 2 }, d };
    }
    return found?.s ?? null;
  };
  aim.current = {
    wall: (px, py) => wallHit(from(px, py)),
    level: (px, py, z) => {
      const q = from(px, py).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -z), new THREE.Vector3());
      return q && { x: q.x, y: q.z };
    },
    under: (px, py) => {
      const hits = from(px, py).intersectObjects(scene.children, true).filter((h) => h.object.userData.sel);
      /* rooms are see-through: what is inside one is meant first, and a room moves only once it is picked */
      const chosen = useStore.getState().sel;
      const hit = hits.find((h) => !h.object.userData.room) ?? hits.find((h) => chosen?.kind === 'room' && h.object.userData.sel.id === chosen.id);
      return hit ? { sel: hit.object.userData.sel as Grabbed, y: hit.point.y } : null;
    },
    at: (px, py) => {
      const box = gl.domElement.getBoundingClientRect(), x = px - box.left, y = py - box.top;
      camera.updateMatrixWorld();
      let best: Spot | null = null, near = 18;
      for (const t of targets) {
        const q = v3(t.x, t.y, t.z).project(camera);
        const d = Math.hypot(((q.x + 1) / 2) * view.width - x, ((1 - q.y) / 2) * view.height - y);
        if (q.z < 1 && d < near) { near = d; best = t; }
      }
      if (best) return best;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((x / view.width) * 2 - 1, 1 - (y / view.height) * 2), camera);
      /* anywhere on the box of a collector or makeup unit is that unit */
      for (const u of units) {
        const b = housing(project0.items.find((i) => i.type === 'unit' && i.x === u.x && i.y === u.y) ?? {});
        if (ray.ray.intersectsBox(new THREE.Box3(v3(u.x - b.w / 2, u.y - b.d / 2, Math.max(0, u.z - b.h / 2)), v3(u.x + b.w / 2, u.y + b.d / 2, Math.max(0, u.z - b.h / 2) + b.h)))) return u;
      }
      /* then the middle of a duct, whatever its height */
      let along: { s: Spot; d: number } | null = null;
      for (const [a, b, duct] of runs) {
        const on = new THREE.Vector3();
        ray.ray.distanceSqToSegment(v3(a.x, a.y, a.z), v3(b.x, b.y, b.z), undefined, on);
        const q = on.clone().project(camera), d = Math.hypot(((q.x + 1) / 2) * view.width - x, ((1 - q.y) / 2) * view.height - y);
        if (q.z < 1 && d < 12 && (!along || d < along.d)) along = { s: { x: on.x, y: on.z, z: a.z, on: 'run', duct }, d };
      }
      if (along) return along.s;
      const hit = (normal: THREE.Vector3, through: THREE.Vector3): THREE.Vector3 | null => ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal, through), new THREE.Vector3());
      if (surface !== 'walls') {
        /* resting on the floor or hung under the ceiling leaves half a foot for the duct itself */
        const z = surface === 'floor' ? 0.5 : surface === 'ceiling' ? H - 0.5 : height;
        const q = hit(new THREE.Vector3(0, 1, 0), v3(0, 0, z));
        return q && { x: q.x, y: q.z, z };
      }
      return wallHit(ray);
    },
  };
  return null;
}

/* what to do next with each tool: first tap, second tap */
const HINT3D: Record<string, [string, string?]> = {
  duct: ['Tap where the run starts: a connection, or a spot on the chosen surface.', 'Now tap where the run goes.'],
  connect: ['Tap the first duct.', 'Now tap the duct to join it to.'],
  room: ['Tap one corner of the room on the floor.', 'Now tap the opposite corner.'],
  opening: ['Pick what goes in below, then tap the wall where it goes (a floor hole: tap the floor).'],
  damper: ['Tap a straight duct where the fire damper goes.'], fit: ['Pick a fitting in the panel, then tap the floor where it goes.'], bin: ['Tap the floor where the dust bin stands.'],
  out: ['Tap the floor where it goes.'], unit: ['Tap the floor where it goes. It can be outside the walls.'], fan: ['Tap where the fan goes. To put it on a wall, choose The walls below.'],
};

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
  const c = useMemo(() => calcOf(project), [project]);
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
      const k = e.duct + e.s.t, side = e.second ? ' ' + sideNames(s.system === 'dust')[1].toLowerCase() : '';
      if (sized.has(k) || e.net < 2) return;
      sized.add(k);
      out.push({ key: 's' + i, text: e.s.t + side, at: v3(e.mid.x, e.mid.y, e.z + (e.s.h ?? e.s.w) / 24 + 0.3), rank: e.s.de + mine('duct', e.duct) });
    });
    for (const i of project.items) {
      const own = mine('item', i.id);
      if (i.type !== 'out' || own) out.push({ key: i.id, text: `${i.name ? i.name + ' ' : ''}${whole(i.cfm)} CFM`, at: v3(i.x, i.y, heightOf(i) + (i.type === 'unit' ? 2.2 : 0.8)), rank: 200 + own });
    }
    if (show.rooms) for (const r of project.rooms) if (r.name) out.push({ key: r.id, text: r.name, at: v3(r.x + r.w / 2, r.y + r.h / 2, 0.2), rank: 100 + mine('room', r.id) });
    return out.sort((a, b) => b.rank - a.rank);
  }, [project, c, sel, show.labels, show.rooms]);

  /* every tool works straight in the picture: tap to place, tap twice to draw, drag to move */
  const tool = useStore((st) => st.tool), drawing = tool !== 'select';
  const [surface, setSurface] = useState<Surface>('height');
  const drawZ = useStore((st) => st.drawZ);
  const [start, setStart] = useState<Spot | null>(null);
  const [said, setSaid] = useState('');
  const aim = useRef<Aim>(null), pressed = useRef<{ x: number; y: number } | null>(null);
  const held = useRef<{ sel: Grabbed; z: number; at: { x: number; y: number }; from: Project; moved: boolean; px: number; py: number } | null>(null);
  drawingNow = drawing;
  useEffect(() => () => { drawingNow = false; }, []);
  useEffect(() => { setStart(null); setSaid(''); }, [tool]);
  const done = (sel: Selection = null) => { setStart(null); setSaid(''); useStore.setState({ tool: 'select', sel }); };
  const targets = useMemo<Spot[]>(() => [
    /* a duct can run to a fan too, as in 2D */
    ...project.items.map((i) => ({ x: i.x, y: i.y, z: heightOf(i), on: 'item' as const })),
    ...c.E.flatMap((e) => [e.a, e.b].map((q) => ({ x: q.x, y: q.y, z: e.z, on: 'duct' as const, duct: e.duct }))),
  ], [project, c]);
  const tap = (px: number, py: number) => {
    const found = aim.current?.at(px, py), st = useStore.getState();
    if (!found) { setSaid(surface === 'walls' ? 'Tap the inside of a wall.' : 'Tap on the drawing.'); return; }
    if (tool === 'connect') {
      if (!found.duct) { setSaid('Tap a duct.'); return; }
      if (!start) { setStart(found); setSaid(''); return; }
      const r = connect(project, start.duct!, found.duct);
      if ('why' in r) { setSaid(r.why); return; }
      st.commit(r.p);
      return done();
    }
    /* things on the floor or a wall are pointed at where they are, not at duct height */
    const low = () => (surface === 'walls' ? found : { ...found, ...aim.current!.level(px, py, 0) });
    if (tool === 'out' || tool === 'unit' || tool === 'fan' || tool === 'damper') {
      /* put down where it was tapped, at the height of what was tapped: the floor, the ceiling, a wall, a set height or a duct */
      const q = surface === 'floor' && !found.on ? low() : found;
      const put = placeItem(project, tool, q, 0.5, surface === 'floor' && !found.on ? undefined : surface === 'height' && !found.on ? drawHeight() : found.z);
      if (put.made) st.commit(put.p);
      return done({ kind: 'item', id: put.id });
    }
    if (tool === 'fit' || tool === 'bin') {
      const q = inBuilding(project, low()), id = tool === 'fit' ? st.placeFit : st.binFor;
      if (!id) { setSaid('First pick a fitting in the panel.'); return; }
      if (tool === 'fit') st.commit({ ...project, extraFittings: project.extraFittings.map((f) => (f.id === id ? { ...f, at: { ...f.at, x: q.x, y: q.y } } : f)) });
      else st.commit({ ...project, items: project.items.map((i) => (i.id === id ? { ...i, binX: q.x, binY: q.y } : i)) });
      useStore.setState({ placeFit: null, binFor: null });
      return done(tool === 'fit' ? { kind: 'extra', id } : { kind: 'item', id });
    }
    if (tool === 'opening') {
      const put = addOpening(project, st.opening === 'floor' ? low() : aim.current!.wall(px, py) ?? low(), st.opening);
      st.commit(put.p);
      return done({ kind: 'opening', id: put.id });
    }
    if (tool === 'room') {
      const q = inBuilding(project, low());
      if (!start) { setStart({ ...q, z: 0 }); setSaid(''); return; }
      const w = quant(Math.abs(q.x - start.x)), h = quant(Math.abs(q.y - start.y));
      if (w < 1 || h < 1) { setSaid('Tap the opposite corner, at least a foot away each way.'); return; }
      const id = newId();
      st.commit({ ...project, rooms: [...project.rooms, { id, name: '', x: Math.min(start.x, q.x), y: Math.min(start.y, q.y), w, h }] });
      return done({ kind: 'room', id });
    }
    const flat = found.on === 'item' || found.on === 'duct' ? found : { ...found, ...snapPoint(project, found, 0.5) };
    if (!start) { setStart(flat); setSaid(''); return; }
    if (Math.hypot(flat.x - start.x, flat.y - start.y) < 0.5) { setSaid('For straight up or down, draw the next run at the new height: the riser is added where it starts. Tap a point off to the side.'); return; }
    const end = flat.on ? flat : { ...flat, ...straighten(project, start, flat, 1) };
    /*
     * A run is level. A typed height wins; then the duct or surface at the far end; a run that ends on a machine or unit,
     * or that leaves a duct for open floor at no typed height, stays at the height it started.
     */
    const z = (surface === 'height' ? drawHeight() : undefined)
      ?? (flat.on === 'item' ? (start.on && start.on !== 'item' ? start.z : undefined) : !flat.on && surface === 'height' && (start.on === 'duct' || start.on === 'run') ? start.z : flat.z);
    st.commit(addDucts(project, newRun(project, start, end), { z, second: st.drawSecond }));
    useStore.setState({ drawSecond: false });
    done();
  };
  const letGo = (keep: boolean) => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    api.current?.hold(false);
    if (!h.moved) return;
    const st = useStore.getState();
    if (keep) st.commit(); else st.cancel();
    useStore.setState({ sel: h.sel });
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { letGo(false); setStart(null); setSaid(''); } };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, []);
  const planeHeight = drawHeight() ?? s.ductElevation;

  return (
    <div className="fill view3d" data-testid="view3d" onPointerDown={(e) => { (document.activeElement as HTMLElement | null)?.blur?.(); e.currentTarget.closest<HTMLElement>('.plan')?.focus({ preventScroll: true }); }}>
      <div className="fill" style={drawing ? { cursor: 'crosshair' } : undefined}
        onPointerDownCapture={(e) => {
          pressed.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
          /* a second finger means zooming, not moving */
          if (!e.isPrimary) return letGo(false);
          if (drawing || e.button !== 0) return;
          const hit = aim.current?.under(e.clientX, e.clientY), at = hit && aim.current!.level(e.clientX, e.clientY, hit.y);
          if (!hit || !at) return;
          api.current?.hold(true);
          held.current = { sel: hit.sel, z: hit.y, at, from: project, moved: false, px: e.clientX, py: e.clientY };
        }}
        onPointerMoveCapture={(e) => {
          const p = pressed.current, h = held.current;
          if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) >= 6) pressed.current = null;
          if (!h || !e.isPrimary || (!h.moved && Math.hypot(e.clientX - h.px, e.clientY - h.py) < 6)) return;
          const at = aim.current?.level(e.clientX, e.clientY, h.z);
          if (!at) return;
          /* held only once it is a drag: capturing the press would swallow the tap that picks */
          if (!h.moved) e.currentTarget.setPointerCapture?.(e.pointerId);
          h.moved = true;
          useStore.getState().preview(move(h.from, h.sel, at.x - h.at.x, at.y - h.at.y, 0.5));
        }}
        onPointerUpCapture={(e) => { const p = pressed.current; pressed.current = null; letGo(true); if (drawing && p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) { toolTap = performance.now(); tap(e.clientX, e.clientY); } }}
        onPointerCancel={() => letGo(false)}>
      <Canvas flat frameloop="demand" camera={{ fov: 30 }} gl={{ antialias: true, preserveDrawingBuffer: true }} dpr={[1, 2]} onPointerMissed={() => { if (!usedByTool()) useStore.setState({ sel: null }); }}>
        <Aimer aim={aim} surface={surface} height={planeHeight} size={[L, W, H]} targets={targets}
          units={project.items.filter((i) => i.type === 'unit').map((i) => ({ x: i.x, y: i.y, z: heightOf(i), on: 'item' as const }))}
          runs={c.E.map((e): [Spot, Spot, string] => [{ x: e.a.x, y: e.a.y, z: e.z }, { x: e.b.x, y: e.b.y, z: e.z }, e.duct])} />
        {start && <mesh position={v3(start.x, start.y, start.z)} raycast={() => null}><sphereGeometry args={[0.6, 16, 12]} /><meshBasicMaterial color={col.sel} depthTest={false} /></mesh>}
        <color attach="background" args={[col.bg]} />
        <ambientLight intensity={1.5} />
        <directionalLight position={[L, H * 6, W * 1.5]} intensity={1.6} />
        <directionalLight position={[-L, H * 3, -W]} intensity={0.6} />
        <Rig id={project.id} look={view} building={[L, W, H]} insets={insets} strip={drawing ? surface : ''} api={api} onFree={free} onLost={onLost} />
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
        {project.openings.filter((o) => o.kind === 'floor').map((o) => (
          <Box key={o.id} x={o.x - o.width / 2} y={o.y - (o.height ?? 2) / 2} z={-0.05} w={o.width} d={o.height ?? 2} h={0.1} color={isSel('opening', o.id) ? col.sel : col.ink} opacity={0.6} sel={{ kind: 'opening', id: o.id }} />
        ))}
        {project.extraFittings.filter((q) => q.at).map((q) => {
          const a = q.at!, across = (q.par.D ?? q.par.W ?? q.par.A ?? 12) / 12, long = (q.par.L ?? q.par.H ?? q.par.D ?? 12) / 12, turned = Math.abs(Math.round((a.turn ?? 0) / 90)) % 2 === 1;
          const w = turned ? across : long, d = turned ? long : across, z = a.z ?? s.ductElevation;
          return <Box key={q.id} x={a.x - w / 2} y={a.y - d / 2} z={z - across / 2} w={w} d={d} h={across} color={isSel('extra', q.id) ? col.sel : col.fit} sel={{ kind: 'extra', id: q.id }} />;
        })}
        {show.walls && project.openings.filter((o) => o.kind !== 'floor').map((o) => (
          <Box key={o.id} x={o.vertical ? o.x - 0.4 : o.x - o.width / 2} y={o.vertical ? o.y - o.width / 2 : o.y - 0.4} z={openingRise(o).sill} w={o.vertical ? 0.8 : o.width} d={o.vertical ? o.width : 0.8} h={openingRise(o).height}
            color={isSel('opening', o.id) ? col.sel : o.kind === 'window' ? col.duct : col.ink} opacity={o.kind === 'window' ? 0.45 : 0.3} sel={{ kind: 'opening', id: o.id }} />
        ))}
        {show.rooms && project.rooms.map((r) => (
          <Box key={r.id} x={r.x} y={r.y} z={0} w={r.w} d={r.h} h={r.ceiling ?? H} color={isSel('room', r.id) ? col.sel : col.room} opacity={0.1} sel={{ kind: 'room', id: r.id }} />
        ))}
        {parts.map((p, i) => <PartMesh key={i} part={p} c={col} selected={sel?.kind === p.kind && sel.id === p.id} />)}
        {project.items.map((i) => {
          const on = isSel('item', i.id), pickIt: Selection = { kind: 'item', id: i.id };
          const z = heightOf(i);
          if (i.type === 'unit') {
            const b = housing(i), bin = dustBin(i, z, project);
            return (
              <group key={i.id}>
                <Box x={i.x - b.w / 2} y={i.y - b.d / 2} z={i.top && i.z === undefined ? 0 : Math.max(0, z - b.h / 2)} w={b.w} d={b.d} h={b.h} color={on ? col.sel : col.fit} sel={pickIt} />
                {bin && <Drum x={bin.x} y={bin.y} d={bin.d} h={bin.h} color={on ? col.sel : col.duct} sel={pickIt} />}
              </group>
            );
          }
          if (i.type === 'damper') return <Box key={i.id} x={i.x - 0.3} y={i.y - 0.3} z={z - 0.3} w={0.6} d={0.6} h={0.6} color={on ? col.sel : col.bad} opacity={0.35} sel={pickIt} />;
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
        {show.arrows && project.items.filter((i) => i.type === 'unit' || i.type === 'fan').map((i) => {
          const way = blows(project, i), roof = !way.x && !way.y, unit = i.type === 'unit', out = unit ? (project.settings.system === 'dust' ? -4 : 4) : 2.4;
          const at = v3(i.x + way.x * out, i.y + way.y * out, heightOf(i) + (roof ? 2 : unit ? 2.8 : 0));
          return <Arrow key={'flow' + i.id} at={at} to={roof ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(way.x, 0, way.y)} length={3.6} color={unit ? col.ink : col.fan} />;
        })}
        {show.arrows && c.E.filter((e) => e.used && e.q && e.net > 3).map((e, i) => {
          const h = heading(e.from, e.end), d = new THREE.Vector3(h.x, 0, h.y);
          /* past the middle, clear of the size label */
          const on = e.net * 0.28, at = v3(e.mid.x + d.x * on, e.mid.y + d.z * on, e.z + (e.s.h ?? e.s.w) / 24 + 0.55);
          return <Arrow key={i} at={at} to={(project.settings.system === 'dust') !== !!e.second ? d.clone().negate() : d} length={2.6} color={col.ink} />;
        })}
      </Canvas>
      </div>
      <div className="tags" ref={layer} aria-hidden="true">{tags.map((g) => <span key={g.key}>{g.text}</span>)}</div>
      <TopStrip ref={above} hint={said || HINT3D[tool]?.[start ? 1 : 0] || 'Drag a thing to move it. Drag empty space to turn. Right-drag or two fingers to pan. Scroll or pinch to zoom. Tap to change.'} />
      <BottomStrip ref={below}>
        <button aria-pressed={tool === 'duct'} onClick={() => useStore.setState({ tool: tool === 'duct' ? 'select' : 'duct', sel: null })}>Draw duct</button>
        {tool === 'duct' && <DrawSide />}
        {tool === 'opening' && <OpeningPick />}
        {drawing && tool !== 'connect' && <SnapToggle />}
        {(tool === 'duct' || tool === 'unit' || tool === 'out' || tool === 'fan') && (
          <label className="snap">Draw on
            <select aria-label="Draw on" value={surface} onChange={(e) => { setSurface(e.target.value as Surface); setStart(null); }}>
              <option value="height">A set height</option>
              <option value="floor">The floor</option>
              <option value="ceiling">The ceiling</option>
              <option value="walls">The walls</option>
            </select>
          </label>
        )}
        {(tool === 'duct' || tool === 'unit' || tool === 'out' || tool === 'fan') && surface === 'height' && (
          <label className="snap">{unitLabel('Height, ft')}
            <input aria-label={unitLabel('Height, ft')} size={4} inputMode="decimal" placeholder={tool === 'duct' ? String(inInches() ? Math.round(s.ductElevation * 12 * 100) / 100 : s.ductElevation) : 'auto'} value={drawZ} onChange={(e) => useStore.setState({ drawZ: e.target.value })} />
          </label>
        )}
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
