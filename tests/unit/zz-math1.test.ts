import { test } from 'vitest';
import { friction, roundEqual, velocityPressure, heatBtuh, dustSize, sizeFor } from '../../src/core/sizing';
import { calc } from '../../src/core/calc';
import { newProject } from '../../src/core/schema';
import { DUST, newId, type Project } from '../../src/core/types';
import { materialLines } from '../../src/core/report';
const log = (...a: unknown[]) => console.log(...a);
const D = (x1: number, y1: number, x2: number, y2: number, extra = {}) => ({ id: newId(), x1, y1, x2, y2, ...extra });
const show = (p: Project) => {
  const c = calc(p);
  let net = 0, draw = 0;
  for (const e of c.E) { draw += e.len; net += e.net; log(`E ${e.s.t} len=${e.len.toFixed(3)} t0=${e.t0.toFixed(3)} t1=${e.t1.toFixed(3)} net=${e.net.toFixed(3)} q=${e.q} v=${e.v.toFixed(0)} tr=${JSON.stringify(e.tr.map(t=>[+t.at.toFixed(3),+t.L.toFixed(3),t.f]))} te=${e.te?.L}`); }
  for (const r of c.risers) log(`R ${r.s.t} z ${r.z0}->${r.z1} rc=${r.rc.toFixed(3)} net=${r.net.toFixed(3)} off=${r.off} at ${r.x.toFixed(3)},${r.y.toFixed(3)}`);
  for (const x of c.extra) log(`X ${x.s.t} ${x.len.toFixed(3)}`);
  for (const [k, f] of Object.entries(c.F)) log(`F ${k} x${f.qty} ${JSON.stringify(f.par)}`);
  log('counts', c.counts, 'worst', c.worst.toFixed(4), 'draw', draw, 'net', net.toFixed(3));
  for (const l of materialLines(p, c)) log('  M', l.row.join(' | '));
  return c;
};
test('sizing', () => {
  log('fric 1000@12', friction(1000, 12), '400@6', friction(400, 6), '2000@16', friction(2000, 16));
  log('re 20x12', roundEqual(20, 12), '12x12', roundEqual(12, 12), '30x10', roundEqual(30, 10));
  log('vp 1000', velocityPressure(1000), '4005', velocityPressure(4005), '2500', velocityPressure(2500));
  log('heat 4000 -35->18', heatBtuh(4000, -35, 18), 'hand', 1.08 * 4000 * 53 * 1.8);
  for (const [q, v] of [[400, 4000], [800, 4000], [1200, 3500], [350, 4000], [1500, 3500]]) { const s = dustSize(q, v); log('dust', q, v, s.t, (q / s.area).toFixed(0)); }
  const set = { shape: 'round' as const, friction: 0.08, maxVelocity: 1200, maxDuctHeight: 14 };
  for (const q of [600, 1200, 4000]) { const s = sizeFor(q, set); log('round', q, s.t, (q / s.area).toFixed(0), friction(q, s.de).toFixed(3)); }
  for (const q of [600, 1200, 4000]) { const s = sizeFor(q, { ...set, shape: 'rect' }); log('rect', q, s.t, (q / s.area).toFixed(0), friction(q, s.de).toFixed(3)); }
});
test('straight and elbow', () => {
  const p = newProject('t', { shape: 'round', friction: 0.08 });
  p.ducts = [D(0, 0, 20, 0), D(20, 0, 20, 10)];
  p.items = [{ id: newId(), type: 'unit', x: 0, y: 0, cfm: 800, name: '' }, { id: newId(), type: 'out', x: 20, y: 10, cfm: 800, name: '' }];
  show(p);
});
test('tee round + wye', () => {
  for (const br of ['tee', 'wye'] as const) {
    log('--- branch', br);
    const p = newProject('t', { shape: 'round', friction: 0.08, branch: br });
    p.ducts = [D(0, 0, 30, 0), D(15, 0, 15, 10)];
    p.items = [{ id: newId(), type: 'unit', x: 0, y: 0, cfm: 1200, name: '' }, { id: newId(), type: 'out', x: 30, y: 0, cfm: 600, name: '' }, { id: newId(), type: 'out', x: 15, y: 10, cfm: 600, name: '' }];
    show(p);
  }
});
test('riser at unit + level riser + drop', () => {
  const p = newProject('t', { shape: 'round', friction: 0.08, ductElevation: 12 });
  p.ducts = [D(0, 0, 20, 0), D(20, 0, 40, 0, { z: 14 })];
  p.items = [{ id: newId(), type: 'unit', x: 0, y: 0, cfm: 800, name: '', z: 3, open: '20' }, { id: newId(), type: 'out', x: 40, y: 0, cfm: 800, name: '', z: 8, open: '10' }];
  show(p);
});
test('dust', () => {
  const p = newProject('t', { ...DUST, length: 48, width: 30, running: 1 } as any);
  const m = (x: number, y: number, cfm: number, port: string) => ({ id: newId(), type: 'out' as const, x, y, cfm, open: port, name: '' });
  p.ducts = [D(4, 8, 42, 8), D(20, 8, 30, 18)];
  p.items = [{ id: newId(), type: 'unit', x: 4, y: 8, cfm: 1200, name: '', open: '6' }, m(42, 8, 400, '4'), m(30, 18, 800, '6')];
  show(p);
  p.settings.running = 2; show(p);
});
