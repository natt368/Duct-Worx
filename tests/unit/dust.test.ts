import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { make, std } from '../../src/core/fittings';
import { jobFittings, materials, summarize } from '../../src/core/report';
import { newProject, readProject, writeProject } from '../../src/core/schema';
import { exampleDustShop } from '../../src/core/sample';
import { dustSize } from '../../src/core/sizing';
import { DUST, type Item, type Project } from '../../src/core/types';
import { openEnds } from './joints';

const machine = (id: string, x: number, y: number, cfm: number, open: string): Item => ({ id, type: 'out', x, y, cfm, open, name: id });
/** Collector at the left, a main to the right, one branch down and one machine at the far end. */
const shop = (): Project => ({
  ...newProject('Shop', DUST),
  items: [{ id: 'u', type: 'unit', x: 5, y: 20, cfm: 1200, name: '' }, machine('saw', 45, 20, 400, '4'), machine('planer', 25, 30, 800, '6')],
  ducts: [{ id: 'main', x1: 5, y1: 20, x2: 45, y2: 20 }, { id: 'br', x1: 25, y1: 20, x2: 25, y2: 30 }],
});

describe('dust collection', () => {
  it('picks the largest stock duct that still moves air fast enough', () => {
    expect(dustSize(800, 3500).w).toBe(6);
    expect(dustSize(400, 4000).w).toBe(4);
    for (const [q, v] of [[400, 3500], [1200, 3500], [2500, 4000]]) expect(q / dustSize(q, v).area).toBeGreaterThanOrEqual(v * 0.99);
  });

  it('sizes for the machines running at once and matches each branch to its port', () => {
    const p = shop(), c = calc(p);
    const size = (x: number, y: number) => c.E.find((e) => e.end.x === x && e.end.y === y)!;
    expect(size(25, 20).q).toBe(800);
    expect(size(45, 20).s.t).toBe('4"');
    expect(size(25, 30).s.t).toBe('6"');
    expect(summarize(p, c).delivered).toBe(800);
    p.settings.running = 2;
    expect(summarize(p, calc(p)).delivered).toBe(1200);
  });

  it('warns about a small collector and about chips settling when the small machine runs alone', () => {
    const p = shop();
    p.items[0].cfm = 600;
    const text = summarize(p, calc(p)).problems.map((q) => q.text).join(' ');
    expect(text).toMatch(/200 more than the collector/);
    expect(text).toMatch(/chips can settle/);
  });

  it('makes a Y with three sizes, a 45° elbow and a blast gate for each machine, all drawable', () => {
    const p = shop(), c = calc(p);
    const rows = materials(p, c).map((r) => r[0]);
    expect(rows).toContain('Blast gate, 4"');
    expect(rows).toContain('Blast gate, 6"');
    expect(rows).toContain('45° round elbow, 6"');
    const y = jobFittings(p, c).find((f) => f.type === 'wye')!;
    expect([y.par.A, y.par.B, y.par.d]).toEqual([6, 4, 6]);
    expect(y.b!.P.map((q) => q.name)).toEqual(['Body', 'Branch', 'Hole in main (layout)', 'Inlet reducer']);
    expect(jobFittings(p, c).filter((f) => f.err)).toEqual([]);
    expect(openEnds(p)).toEqual([]);
  });

  it('takes the Y and elbow off the straight branch', () => {
    const c = calc(shop()), branch = c.E.find((e) => e.end.y === 30)!, y = c.wyes[0];
    expect(branch.t0).toBeCloseTo(y.to.y - 20, 6);
    expect(branch.net).toBeCloseTo(10 - branch.t0, 6);
    expect(y.to.x).toBeCloseTo(25, 6);
  });

  it('lets each opening of a Y on the plan be set by hand', () => {
    const p = shop(), label = jobFittings(p).find((f) => f.type === 'wye')!.label;
    p.fittingOverrides[label] = { A: 8, B: 7, d: 5 };
    const y = jobFittings(p).find((f) => f.type === 'wye')!;
    expect([y.par.A, y.par.B, y.par.d]).toEqual([8, 7, 5]);
    expect(y.err).toBeUndefined();
  });

  it('draws any reasonable Y, and keeps the dust settings in the file', () => {
    for (const [A, B, d] of [[4, 4, 4], [8, 6, 4], [10, 10, 10], [6, 8, 6], [24, 18, 12]])
      expect(() => make('wye', std('wye', { A, B, d }), newProject('x').settings)).not.toThrow();
    const back = readProject(writeProject(shop())).settings;
    expect([back.system, back.branch, back.running]).toEqual(['dust', 'wye', 1]);
  });
});

describe('mistakes that would cost money', () => {
  const texts = (p: Project) => summarize(p, calc(p)).problems.map((q) => q.text).join('\n');

  it('flags a machine sitting on the run, where no branch is counted', () => {
    const p = shop();
    p.items.push(machine('sander', 35, 20, 400, '4'));
    expect(texts(p)).toMatch(/1 machine sits on the run itself/);
  });

  it('flags Y sizes set by hand that no longer match the duct, and settings left behind', () => {
    const p = shop(), label = jobFittings(p).find((f) => f.type === 'wye')!.label;
    p.fittingOverrides[label] = { A: 8 };
    expect(texts(p)).toMatch(/set by hand don't match/);
    p.fittingOverrides = { 'gone fitting': { L: 9 } };
    expect(texts(p)).toMatch(/no longer used/);
  });

  it('checks low air with one machine open even when two are set to run', () => {
    const p = shop();
    p.settings.running = 2;
    p.items[1].cfm = 400;
    p.items[2] = machine('planer', 25, 30, 400, '4');
    expect(texts(p)).toMatch(/chips can settle/);
  });

  it('checks each collector against its own duct, and two Ys at one point', () => {
    const p = shop();
    p.items[0].cfm = 300;
    p.items.push({ id: 'u2', type: 'unit', x: 5, y: 40, cfm: 2000, name: '' }, machine('s2', 20, 40, 400, '4'));
    p.ducts.push({ id: 'other', x1: 5, y1: 40, x2: 20, y2: 40 }, { id: 'up', x1: 25, y1: 20, x2: 25, y2: 10 });
    p.items.push(machine('s3', 25, 10, 400, '4'));
    expect(texts(p)).toMatch(/500 more than the collector/);
    expect(texts(p)).toMatch(/Two Y branches meet/);
  });

  it('keeps the whole main when the Y body ends short of the joint', () => {
    const p = shop(), label = jobFittings(p).find((f) => f.type === 'wye')!.label;
    const total = () => { const c = calc(p), main = c.E.filter((e) => e.duct === 'main'); return main.reduce((a, e) => a + e.net, 0) + c.extra.reduce((a, x) => a + x.len, 0) + (c.F[label].par.M + (main[1].tr[0]?.L ?? 0) * 12) / 12; };
    const before = total();
    p.fittingOverrides[label] = { L: 24 };
    expect(total()).toBeCloseTo(before, 6);
  });

  it('counts the main under a straight tap', () => {
    const p = shop();
    p.settings.branch = 'tee';
    const c = calc(p), main = c.E.filter((e) => e.duct === 'main');
    const reducers = main.reduce((a, e) => a + e.tr.reduce((s, t) => s + t.L, 0), 0);
    expect(main.reduce((a, e) => a + e.net, 0) + c.extra.reduce((a, x) => a + x.len, 0) + reducers + 2.5).toBeCloseTo(40, 6);
  });
});

describe('the example wood shop', () => {
  it('has nothing wrong with it, three Ys, and every pattern drawn', () => {
    const p = exampleDustShop(), c = calc(p), s = summarize(p, c), f = jobFittings(p);
    expect(s.problems).toEqual([]);
    expect(f.filter((q) => q.type === 'wye').reduce((n, q) => n + q.qty, 0)).toBe(3);
    expect(f.every((q) => q.b)).toBe(true);
    expect(readProject(writeProject(p)).ducts).toEqual(p.ducts);
  });
});
