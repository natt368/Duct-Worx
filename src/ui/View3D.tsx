/* The 3D view. Same project and selection as the plan. Drawn with three.js, nothing fetched from outside. */
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { calc } from '../core/calc';
import { whole } from '../core/format';
import { solids, type Part } from '../core/solid';
import { useStore, type Selection } from '../state/store';

type Preset = 'corner' | 'top' | 'front' | 'side';
/* plan (x, y, height) to three.js, where y is up */
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, z, y);

function colours(dark: boolean) {
  return dark
    ? { bg: '#0e1216', floor: '#1c242b', grid: '#38434d', wall: '#a5b1bc', room: '#8fa0b0', duct: '#6fa3ff', fit: '#3a62ab', bad: '#ff8d73', fan: '#ff8d73', ink: '#eef2f5', sel: '#ffd23f', paper: '#12171c' }
    : { bg: '#eef0f2', floor: '#ffffff', grid: '#dfe3e7', wall: '#55606b', room: '#7b8894', duct: '#6f9be8', fit: '#1550b8', bad: '#b3341c', fan: '#b3341c', ink: '#14191f', sel: '#f08a00', paper: '#ffffff' };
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

/** Text that stays the same size on screen (13px). */
function Label({ text, at, c }: { text: string; at: THREE.Vector3; c: Colours }) {
  const height = useThree((s) => s.size.height), fov = useThree((s) => (s.camera as THREE.PerspectiveCamera).fov);
  const made = useMemo(() => {
    const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!, px = 39;
    g.font = `600 ${px}px Barlow, sans-serif`;
    canvas.width = Math.ceil(g.measureText(text).width) + 16;
    canvas.height = px + 16;
    g.font = `600 ${px}px Barlow, sans-serif`;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 9;
    g.strokeStyle = c.paper;
    g.strokeText(text, 8, canvas.height / 2);
    g.fillStyle = c.ink;
    g.fillText(text, 8, canvas.height / 2);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return { map, w: canvas.width / 3, h: canvas.height / 3 };
  }, [text, c]);
  useEffect(() => () => made.map.dispose(), [made]);
  const unit = (2 * Math.tan((fov * Math.PI) / 360)) / Math.max(1, height);
  return (
    <sprite position={at} scale={[made.w * unit, made.h * unit, 1]} renderOrder={10} raycast={() => null}>
      <spriteMaterial map={made.map} sizeAttenuation={false} depthTest={false} transparent />
    </sprite>
  );
}

const pick = (sel: Selection) => (e: ThreeEvent<MouseEvent>) => {
  if (e.delta > 4) return; /* that was a drag to orbit */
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
      <mesh geometry={geo} onClick={sel ? pick(sel) : undefined} raycast={sel ? undefined : () => null}>
        <meshLambertMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
      </mesh>
      {edges && <lineSegments geometry={line} raycast={() => null}><lineBasicMaterial color={color} /></lineSegments>}
    </group>
  );
}

/** Orbit, pan and zoom, plus the preset views. */
function Rig({ preset, n, size, centre }: { preset: Preset; n: number; size: [number, number]; centre: [number, number, number] }) {
  const { camera, gl, invalidate } = useThree();
  const controls = useRef<OrbitControls | null>(null);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    const o = new OrbitControls(camera, gl.domElement);
    o.addEventListener('change', () => invalidate());
    o.screenSpacePanning = true;
    controls.current = o;
    return () => o.dispose();
  }, [camera, gl, invalidate]);
  useEffect(() => {
    const [L, W] = size, target = v3(...centre);
    const fov = ((camera as THREE.PerspectiveCamera).fov * Math.PI) / 180, t = Math.tan(fov / 2);
    const wide = preset === 'side' ? W : preset === 'corner' ? Math.hypot(L, W) * 0.9 : L;
    const tall = preset === 'top' ? W : preset === 'corner' ? Math.hypot(L, W) * 0.55 : 24;
    const depth = preset === 'front' ? W / 2 : preset === 'side' ? L / 2 : 0;
    const dist = 1.08 * Math.max(wide / (2 * t * aspect), tall / (2 * t)) + depth;
    const dir = { corner: v3(0.55, 0.65, 0.55), top: v3(0, 0.001, 1), front: v3(0, 1, 0.02), side: v3(1, 0, 0.02) }[preset].normalize();
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.near = 0.5;
    camera.far = dist * 6 + 1000;
    camera.updateProjectionMatrix();
    controls.current?.target.copy(target);
    controls.current?.update();
    invalidate();
  }, [preset, n, size[0], size[1], aspect > 1]);
  return null;
}

const SHOW = [['walls', 'Walls'], ['rooms', 'Rooms'], ['labels', 'Labels'], ['arrows', 'Airflow']] as const;

export default function View3D() {
  const project = useStore((s) => s.project)!;
  const sel = useStore((s) => s.sel);
  const c = useMemo(() => calc(project), [project]);
  const parts = useMemo(() => solids(project, c), [project, c]);
  const col = colours(useDark());
  const [view, setView] = useState<{ preset: Preset; n: number }>({ preset: 'corner', n: 0 });
  const [show, setShow] = useState({ walls: true, rooms: true, labels: true, arrows: true });
  const s = project.settings, L = s.length, W = s.width, H = s.wallHeight;
  const grid = useMemo(() => {
    const pts: THREE.Vector3[] = [], step = Math.max(L, W) > 200 ? 10 : 5;
    for (let x = 0; x <= L; x += step) pts.push(v3(x, 0, 0.02), v3(x, W, 0.02));
    for (let y = 0; y <= W; y += step) pts.push(v3(0, y, 0.02), v3(L, y, 0.02));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [L, W]);
  useEffect(() => () => grid.dispose(), [grid]);
  const isSel = (kind: string, id: string) => sel?.kind === kind && sel.id === id;
  const sized = new Set<string>();

  return (
    <div className="plan view3d" data-testid="view3d">
      <Canvas frameloop="demand" camera={{ fov: 40 }} gl={{ antialias: true, preserveDrawingBuffer: true }} dpr={[1, 2]} onPointerMissed={() => useStore.setState({ sel: null })}
        fallback={<p className="banner">This browser cannot draw 3D. Turn on graphics acceleration, or use the 2D plan.</p>}>
        <color attach="background" args={[col.bg]} />
        <ambientLight intensity={1.5} />
        <directionalLight position={[L, H * 6, W * 1.5]} intensity={1.6} />
        <directionalLight position={[-L, H * 3, -W]} intensity={0.6} />
        <Rig preset={view.preset} n={view.n} size={[L, W]} centre={[L / 2, W / 2, H / 3]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={v3(L / 2, W / 2, 0)} raycast={() => null}>
          <planeGeometry args={[L, W]} />
          <meshBasicMaterial color={col.floor} side={THREE.DoubleSide} />
        </mesh>
        <lineSegments geometry={grid} raycast={() => null}><lineBasicMaterial color={col.grid} /></lineSegments>
        {show.walls && ([[0, -0.3, L, 0.3], [0, W, L, 0.3], [-0.3, 0, 0.3, W], [L, 0, 0.3, W]] as const).map(([x, y, w, d], i) => (
          <Box key={i} x={x} y={y} z={0} w={w} d={d} h={H} color={col.wall} opacity={0.08} />
        ))}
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
          const joined = c.E.find((e) => (e.a.x === i.x && e.a.y === i.y) || (e.b.x === i.x && e.b.y === i.y));
          const z = i.z ?? joined?.z ?? (i.type === 'fan' ? H - 2 : s.ductElevation);
          if (i.type === 'unit') return <Box key={i.id} x={i.x - 2.5} y={i.y - 2.5} z={Math.max(0, z - 2)} w={5} d={5} h={4} color={on ? col.sel : col.fit} sel={pickIt} />;
          if (i.type === 'out') return <Box key={i.id} x={i.x - 0.8} y={i.y - 0.8} z={z - 0.15} w={1.6} d={1.6} h={0.3} color={on ? col.sel : c.N[i.x + ',' + i.y]?.hit ? col.ink : col.bad} sel={pickIt} />;
          return <Box key={i.id} x={i.x - 1.2} y={i.y - 1.2} z={z - 0.5} w={2.4} d={2.4} h={1} color={on ? col.sel : col.fan} sel={pickIt} />;
        })}
        {show.arrows && c.E.filter((e) => e.used && e.q && e.net > 3).map((e, i) => {
          const d = new THREE.Vector3(Math.sign(e.end.x - e.from.x), 0, Math.sign(e.end.y - e.from.y));
          const at = v3(e.mid.x, e.mid.y, e.z + (e.s.h ?? e.s.w) / 24 + 0.55);
          return (
            <mesh key={i} position={at} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)} raycast={() => null}>
              <coneGeometry args={[0.45, 1.4, 12]} />
              <meshBasicMaterial color={col.fit} />
            </mesh>
          );
        })}
        {show.labels && c.E.map((e, i) => {
          /* one size label per duct and size, so long runs do not repeat themselves */
          const k = e.duct + e.s.t;
          if (sized.has(k) || e.net < 2) return null;
          sized.add(k);
          return <Label key={'s' + i} c={col} text={e.s.t} at={v3(e.mid.x, e.mid.y, e.z + (e.s.h ?? e.s.w) / 24 + 1.6)} />;
        })}
        {show.labels && project.items.filter((i) => i.type !== 'out').map((i) => (
          <Label key={i.id} c={col} text={`${i.name ? i.name + ' ' : ''}${whole(i.cfm)} CFM`} at={v3(i.x, i.y, (i.z ?? (i.type === 'fan' ? H - 2 : s.ductElevation)) + 3.2)} />
        ))}
        {show.labels && show.rooms && project.rooms.filter((r) => r.name).map((r) => <Label key={r.id} c={col} text={r.name} at={v3(r.x + r.w / 2, r.y + r.h / 2, 1)} />)}
      </Canvas>
      <p className="hint">Drag to turn. Right-drag or two fingers to move. Scroll or pinch to zoom. Tap a part to change it.</p>
      <div className="show" role="group" aria-label="Show">
        {SHOW.map(([k, label]) => <button key={k} aria-pressed={show[k]} onClick={() => setShow({ ...show, [k]: !show[k] })}>{label}</button>)}
      </div>
      <div className="zoom" role="group" aria-label="Preset views">
        {(['corner', 'top', 'front', 'side'] as const).map((p) => <button key={p} onClick={() => setView({ preset: p, n: view.n + 1 })}>{p[0].toUpperCase() + p.slice(1)}</button>)}
      </div>
    </div>
  );
}
