import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { make, std } from '../../src/core/fittings';
import { setLength } from '../../src/core/edit';
import { feet, parseFeet } from '../../src/core/format';
import { jobFittings, joinSpots } from '../../src/core/report';
import { readProject, writeProject } from '../../src/core/schema';
import { materials, summarize } from '../../src/core/report';
import { DEFAULTS, newProject } from '../../src/core/schema';
import { dustBin, toFace, type Project } from '../../src/core/types';

/** A 40 × 30 building with a makeup air unit at (5, 10) and one straight round run along y = 10. */
const job = (pieces: number[], cfm = 800): Project => {
  const p = newProject('t', { shape: 'round', length: 60, width: 30 });
  p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm, name: '' });
  let x = 5;
  pieces.forEach((len, i) => { p.ducts.push({ id: 'd' + i, x1: x, y1: 10, x2: x + len, y2: 10 }); x += len; });
  p.items.push({ id: 'o', type: 'out', x, y: 10, cfm, name: '' });
  return p;
};
const lengths = (p: Project) => +(materials(p, calc(p))[0][1].match(/\((\d+) ×/)![1]);

describe('Opus math review fixes', () => {
  it('a straight run drawn in pieces is one pipe, cut from whole 10 ft lengths', () => {
    expect(lengths(job([6, 6, 6, 6, 8.5]))).toBe(lengths(job([32.5])));
  });
  it('an outlet sitting on a run does not cut the pipe, and gets its opening listed', () => {
    const p = job([16, 16]);
    p.items.push({ id: 'mid', type: 'out', x: 21, y: 10, cfm: 0.0001, name: '' });
    const c = calc(p), rows = materials(p, c);
    expect(rows.some((r) => r[0].startsWith('Outlet opening in the side of the duct'))).toBe(true);
    expect(lengths(p)).toBe(lengths(job([32])));
  });
  it('a riser at the unit leaves the side of the box: two elbow radii of level run, then the duct', () => {
    const p = job([30]);
    p.items[0].z = 3; p.settings.ductElevation = 13;
    const c = calc(p), e = c.E[0], r = c.risers.find((v) => v.node)!;
    expect(r.off).toBeCloseTo(2.5 + r.rc, 6);
    expect(e.t0).toBeCloseTo(2.5 + 2 * r.rc, 6);
    expect(r.net).toBeCloseTo(10 - 2 * r.rc, 6);
  });
  it('warns when a joint sits inside a big collector box', () => {
    const p = job([3, 20]);
    p.items[0].w = 10; p.items[0].d = 10;
    expect(toFace(p.items[0], { x: 1, y: 0 })).toBe(5);
    expect(summarize(p, calc(p)).problems.some((q) => /inside the unit box/.test(q.text))).toBe(true);
  });
  it('the square offset keeps its full width all the way through', () => {
    const f = make('boff', std('boff', { W: 20, H: 14, O: 8, L: 24 }), { ...DEFAULTS, seam: 0, end: 0 });
    const cheek = f.F.filter((face) => face.every((q) => q[2] === 0));
    /* each floor quad spans low edge to high edge: its square width is the duct width */
    for (const q of cheek) {
      const [a, b, c] = q, tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty);
      const across = Math.abs(((c[0] - a[0]) * -ty + (c[1] - a[1]) * tx) / L);
      expect(across).toBeGreaterThan(19.8);
    }
  });
  it('a 45° branch is 6" long, not 7"', () => {
    expect(std('tap', { D: 12, d: 6, a: 45 }).L).toBe(6);
  });
  it('the collector discharge is sized for clean air, not chip speed', () => {
    const p = newProject('t', { system: 'dust', shape: 'round', branch: 'wye', length: 40, width: 30 });
    p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 1200, name: '', open: '6' });
    p.items.push({ id: 'm', type: 'out', x: 25, y: 10, cfm: 1200, name: '', open: '6' });
    p.ducts.push({ id: 'a', x1: 5, y1: 10, x2: 25, y2: 10 }, { id: 'b', x1: 5, y1: 10, x2: 5, y2: 0, second: true });
    const out = calc(p).E.find((e) => e.second)!;
    expect(out.v).toBeLessThanOrEqual((p.settings.maxVelocity ?? 6000) + 1);
    expect(out.s.w).toBeGreaterThanOrEqual(7);
  });
});

describe('glitch fixes', () => {
  it('typing a length moves the free end, and never cuts a machine off', () => {
    const p = job([20]);
    p.ducts.push({ id: 'spur', x1: 25, y1: 10, x2: 25, y2: 20 });
    expect(setLength(p, 'd0', 10)).toMatch(/Both ends are joined/);
    const q = setLength(p, 'spur', 6) as Project;
    expect(q.ducts.find((d) => d.id === 'spur')).toMatchObject({ x1: 25, y1: 10, x2: 25, y2: 16 });
    /* drawn from the free end toward the unit: that free end is the one that moves */
    const r = newProject('t', {});
    r.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 500, name: '' });
    r.ducts.push({ id: 'x', x1: 30, y1: 10, x2: 5, y2: 10 });
    const t = setLength(r, 'x', 15) as Project;
    expect(t.ducts[0]).toMatchObject({ x1: 20, y1: 10, x2: 5, y2: 10 });
    expect(setLength(r, 'x', 900)).toMatch(/600 ft/);
    /* a branch whose end sits on the side of the main: that end is joined, so the far end moves */
    const b = job([30]);
    b.ducts.push({ id: 'br', x1: 20, y1: 10, x2: 20, y2: 20 });
    b.items.push({ id: 'o2', type: 'out', x: 20, y: 20, cfm: 100, name: '' });
    expect(setLength(b, 'br', 5)).toMatch(/Both ends are joined/);
    delete b.items[2];
    b.items = b.items.filter(Boolean);
    expect((setLength(b, 'br', 5) as Project).ducts.find((d) => d.id === 'br')).toMatchObject({ x1: 20, y1: 10, x2: 20, y2: 15 });
    /* shortening a duct past a branch on it would leave the branch hanging */
    const m = job([30]);
    m.items = m.items.filter((i) => i.type !== 'out');
    m.ducts.push({ id: 'br', x1: 25, y1: 10, x2: 25, y2: 20 });
    expect(setLength(m, 'd0', 10)).toMatch(/joins this duct past/);
    expect(setLength(m, 'd0', 25)).not.toBeTypeOf('string');
  });
  it('reads back every length it shows', () => {
    for (const v of [14.140625, 10.5 + 1 / 24, 0.5, 7, 3.0052083]) expect(parseFeet(feet(v))).toBeCloseTo(Math.round(v * 192) / 192, 6);
    expect(parseFeet('6 1/2"')).toBeCloseTo(6.5 / 12, 9);
    expect(parseFeet("10' 6 1/2\"")).toBeCloseTo(10 + 6.5 / 12, 9);
    expect(parseFeet("10' 1/4\"")).toBeCloseTo(10 + 0.25 / 12, 9);
  });
  it('keeps the connection set on an extra fitting', () => {
    const p = job([20]);
    p.extraFittings.push({ id: 'x1', type: 'relb', name: '', qty: 2, par: std('relb', { D: 8 }), join: 'Beaded crimp' });
    const q = jobFittings(p).find((f) => f.extra === 'x1')!;
    expect(q.join).toBe('Beaded crimp');
    expect(materials(p, calc(p)).some((r) => /beaded crimp/.test(r[0]))).toBe(true);
    expect(summarize(p, calc(p)).problems.some((w) => /no longer used/.test(w.text))).toBe(false);
  });
  it('a wide square offset is drawable at its standard length', () => {
    for (const [W, O] of [[40, 4], [30, 3], [36, 6]]) expect(() => make('boff', std('boff', { W, H: 14, O }), DEFAULTS)).not.toThrow();
    expect(std('boff', { W: 20, H: 14, O: 8, L: 40 }).L).toBe(40);
  });
  it('at a unit with a smaller opening, the riser is the opening size and the reducer comes after it', () => {
    const p = job([30], 1500);
    p.items[0].open = '10'; p.items[0].z = 3;
    const c = calc(p), r = c.risers.find((v) => v.node)!;
    expect(r.s.w).toBe(10);
    expect(c.E[0].tr[0].at).toBeGreaterThanOrEqual(r.off! + r.rc - 1e-6);
  });
  it('an outlet where the duct turns gets no side opening', () => {
    const p = job([20]);
    p.ducts.push({ id: 'up', x1: 25, y1: 10, x2: 25, y2: 0 });
    p.items.push({ id: 'o2', type: 'out', x: 25, y: 0, cfm: 300, name: '' });
    expect(materials(p, calc(p)).some((r) => r[0].startsWith('Outlet opening'))).toBe(false);
  });
});

describe('dust bin and connection labels', () => {
  it('a bin stands under the collector when it fits, in front when it does not, and is on the list', () => {
    const p = job([20]);
    p.settings.system = 'dust';
    p.items[0].binD = 23.5; p.items[0].binH = 35;
    const under = dustBin(p.items[0], 13)!, front = dustBin(p.items[0], 3)!;
    expect(under).toMatchObject({ x: 5, y: 10, under: true });
    expect(front.under).toBe(false);
    expect(front.y).toBeCloseTo(10 + 2.5 + 23.5 / 24 + 0.25, 9);
    /* 35" plus 3" for the lid must fit under the box */
    expect(dustBin(p.items[0], 2 + 38 / 12)!.under).toBe(true);
    expect(dustBin(p.items[0], 2 + 37 / 12)!.under).toBe(false);
    expect(materials(p, calc(p)).some((r) => r[0].startsWith('55 gal drum, 23 1/2" across × 35" tall'))).toBe(true);
    const back = readProject(writeProject(p));
    expect(back.items[0]).toMatchObject({ binD: 23.5, binH: 35 });
  });
  it('writes each fitting\u2019s connection once on the plan and on its picture labels', () => {
    const p = job([20, 20]);
    p.ducts[1] = { id: 'd1', x1: 25, y1: 10, x2: 25, y2: 28 };
    p.items[1] = { ...p.items[1], x: 25, y: 28 };
    const c = calc(p), elbow = Object.keys(c.F).find((f) => /elbow/.test(f))!;
    expect(joinSpots(p, c)).toEqual([]);
    p.joins = { [elbow]: 'Crimped end' };
    const spots = joinSpots(p, calc(p));
    expect(spots).toHaveLength(1);
    expect(Math.hypot(spots[0].x - 25, spots[0].y - 10)).toBeLessThan(2);
    const q = jobFittings(p).find((f) => f.label === elbow)!;
    expect(q.b!.M.every(([, t]) => t.endsWith(', crimped end'))).toBe(true);
  });
});

it('the plan marks only fittings joined differently from the usual', () => {
  const p = job([20, 20]);
  p.ducts[1] = { id: 'd1', x1: 25, y1: 10, x2: 25, y2: 28 };
  p.items[1] = { ...p.items[1], x: 25, y: 28 };
  p.settings.join = 'Crimped end';
  const c = calc(p), elbow = Object.keys(c.F).find((f) => /elbow/.test(f))!;
  expect(joinSpots(p, c, false)).toEqual([]);
  p.joins = { [elbow]: 'Drawband' };
  expect(joinSpots(p, calc(p), false).map((q) => q.text)).toEqual(['Drawband']);
});

describe('second math check fixes', () => {
  it('reads fractions under an inch after feet', () => {
    expect(parseFeet("42' 11/16\"")).toBeCloseTo(42 + 11 / 16 / 12, 9);
    expect(parseFeet("42' 1 1/16\"")).toBeCloseTo(42 + 17 / 16 / 12, 9);
    for (let i = 0; i < 2000; i++) { const v = Math.round(Math.random() * 600 * 192) / 192; expect(parseFeet(feet(v))).toBeCloseTo(v, 6); }
  });
  it('dust pressure follows each machine\u2019s own air when one runs at a time', () => {
    const p = newProject('t', { system: 'dust', shape: 'round', branch: 'wye', running: 1, length: 60, width: 40 });
    p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 1500, name: '', z: 13 });
    p.items.push({ id: 'big', type: 'out', x: 30, y: 30, cfm: 800, name: 'Planer', open: '6', z: 13 });
    p.items.push({ id: 'small', type: 'out', x: 45, y: 10, cfm: 400, name: 'Saw', open: '4', z: 13 });
    p.ducts.push({ id: 'm', x1: 5, y1: 10, x2: 25, y2: 10 }, { id: 'b', x1: 25, y1: 10, x2: 30, y2: 30 }, { id: 'r', x1: 25, y1: 10, x2: 45, y2: 10 });
    const c = calc(p), main = c.E.find((e) => e.duct === 'm')!;
    /* the main is sized for the bigger machine... */
    expect(main.q).toBe(800);
    /* ...but the saw's path is priced with the saw's own 400 CFM on it, so the worst is lower than pricing every section at its size air */
    const everySectionFull = Math.max(...Object.values(c.N).filter((n) => n.out).map((n) => n.dp));
    expect(c.worst).toBeGreaterThan(0.5);
    expect(c.worst).toBeLessThan(everySectionFull - 0.1);
    /* with both running, each path carries both machines' air on the shared main: back to the full figure */
    p.settings.running = 2;
    const both = calc(p);
    expect(both.worst).toBeCloseTo(Math.max(...Object.values(both.N).filter((n) => n.out).map((n) => n.dp)), 6);
  });
  it('a riser between level ducts stays the incoming size, the reducer after it', () => {
    const p = job([20, 20], 2000);
    p.ducts[1].z = 16; p.items.push({ id: 'mid', type: 'out', x: 25, y: 10, cfm: 800, name: '' });
    const c = calc(p), up = c.risers.find((r) => r.z1 === 16)!, into = c.E.find((e) => e.duct === 'd0')!, out = c.E.find((e) => e.duct === 'd1')!;
    expect(up.s.t).toBe(into.s.t);
    if (out.s.t !== into.s.t) expect(out.tr[0].at).toBeGreaterThanOrEqual(up.rc - 1e-6);
  });
  it('the sheet metal total is the sum of the lines shown', () => {
    const p = job([23.3, 17.7]);
    const rows = materials(p, calc(p)), lb = (t: string) => +(rows.find((r) => r[0].startsWith(t))?.[2].replace(/[^\d]/g, '') ?? 0);
    expect(lb('Sheet metal total')).toBe(lb('Flat sheet for the fittings') + lb('Straight duct surface'));
  });
});

describe('third Opus check fixes', () => {
  it('a bin beside the collector takes a side no duct leaves by, inside the building', () => {
    const p = job([20]);
    p.settings.system = 'dust';
    const u = p.items[0];
    u.binD = 23.5; u.binH = 35;
    /* the run leaves to the right; in front is free */
    expect(dustBin(u, 3, p)).toMatchObject({ x: 5, under: false, clear: true });
    expect(dustBin(u, 3, p)!.y).toBeGreaterThan(10);
    /* a duct leaving toward the front: it goes behind */
    p.ducts.push({ id: 'f', x1: 5, y1: 10, x2: 5, y2: 25 });
    expect(dustBin(u, 3, p)!.y).toBeLessThan(10);
    /* against the back wall too: left */
    u.y = 2.5; p.ducts.forEach((d) => { if (d.y1 === 10) d.y1 = 2.5; if (d.y2 === 10) d.y2 = 2.5; });
    p.items[1].y = 2.5;
    const b = dustBin(u, 3, p)!;
    expect(b.clear).toBe(true);
    expect(b.x).toBeLessThan(5);
    /* no bin in a makeup air job */
    p.settings.system = undefined;
    expect(dustBin(u, 3, p)).toBeNull();
  });
  it('a drop to a machine off a main that carries on reduces to the port at the bottom', () => {
    const p = newProject('t', { system: 'dust', shape: 'round', branch: 'wye', length: 60, width: 30 });
    p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 1500, name: '', z: 13 });
    p.items.push({ id: 'j', type: 'out', x: 25, y: 10, cfm: 600, name: 'Jointer', open: '4', z: 3 });
    p.items.push({ id: 'e', type: 'out', x: 45, y: 10, cfm: 400, name: 'Saw', open: '4', z: 13 });
    p.ducts.push({ id: 'a', x1: 5, y1: 10, x2: 25, y2: 10 }, { id: 'b', x1: 25, y1: 10, x2: 45, y2: 10 });
    const c = calc(p), names = Object.keys(c.F);
    expect(names.some((f) => /reducer, 5" to 4"/.test(f))).toBe(true);
    const fall = c.risers.find((r) => !r.outDir)!;
    expect(fall.net).toBeLessThan(10 - fall.rc - 0.5);
  });
});
