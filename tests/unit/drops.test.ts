import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { materials, summarize } from '../../src/core/report';
import { exampleDustShop } from '../../src/core/sample';
import { newProject } from '../../src/core/schema';
import { velocityPressure } from '../../src/core/sizing';
import { DUST, type Project } from '../../src/core/types';
import { openEnds } from './joints';

/** A unit at (5, 10), a level main to (45, 10), a drop to an outlet or machine at (25, 10), and one more at the end. */
const job = (dust: boolean, shape: 'round' | 'rect' = 'round'): Project => {
  const p = newProject('d', dust ? { ...DUST, length: 60, width: 30 } : { shape, length: 60, width: 30 });
  p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: dust ? 800 : 1000, name: '' });
  p.items.push({ id: 'm', type: 'out', x: 25, y: 10, cfm: 400, name: 'Drop', z: 3, ...(dust && { open: '4' }) });
  p.items.push({ id: 'e', type: 'out', x: 45, y: 10, cfm: dust ? 800 : 600, name: 'End', ...(dust && { open: '4' }) });
  p.ducts.push({ id: 'a', x1: 5, y1: 10, x2: 25, y2: 10 }, { id: 'b', x1: 25, y1: 10, x2: 45, y2: 10 });
  return p;
};

describe('a drop off a main that carries on', () => {
  it('dust: a 45° Y leaning down, a 45° elbow, then the pipe; lengths add up to the drawing', () => {
    const p = job(true), c = calc(p), e = c.E.find((x) => x.duct === 'a')!, on = c.E.find((x) => x.duct === 'b')!;
    expect(e.s.t).toBe('6"');
    const fall = c.risers.find((r) => r.wye)!;
    expect(fall).toBeDefined();
    expect(Object.keys(c.F)).toEqual(expect.arrayContaining(['Y branch, 4" branch on 6"', '45° round elbow, 4"']));
    expect(Object.keys(c.counts).some((k) => k.startsWith('Take-off'))).toBe(false);
    expect(c.counts['Blast gate, 4"']).toBe(2);
    const y = c.F['Y branch, 4" branch on 6"'].par, el = c.F['45° round elbow, 4"'].par;
    const end = y.A / 24 / Math.SQRT1_2 + y.L / 12, turn = (el.R / 12) * Math.tan(Math.PI / 8), leg = end + turn;
    /* down: the Y's leg and the elbow, then straight pipe to the 3 ft port */
    expect(fall.net).toBeCloseTo(10 - leg * Math.SQRT1_2 - turn, 6);
    expect(leg * Math.SQRT1_2 + turn + fall.net).toBeCloseTo(10, 6);
    /* along: the unit's side, duct, the Y body (ending at the drop), the reducer to the 4" run, duct */
    expect(2.5 + e.net + y.M / 12 + on.net + 1).toBeCloseTo(40, 6);
    expect(e.net).toBeCloseTo(20 - 2.5 - y.M / 12, 6);
    expect(summarize(p, c).problems.some((q) => /on the run itself/.test(q.text))).toBe(false);
    expect(summarize(p, c).ductLength).toBeCloseTo(e.net + on.net + fall.net + c.extra.reduce((a, x) => a + x.len, 0), 6);
    expect(openEnds(p)).toEqual([]);
  });
  it('makeup air: a collar in the bottom of the main and a straight pipe down, no elbow', () => {
    for (const shape of ['round', 'rect'] as const) {
      const p = job(false, shape), c = calc(p), e = c.E.find((x) => x.duct === 'a')!;
      const fall = c.risers.find((r) => r.collar)!;
      expect(fall).toBeDefined();
      const name = `Bottom collar on the main, ${fall.s.t} on ${e.s.t}`;
      expect(c.F[name]?.qty).toBe(1);
      expect(Object.values(c.F).some((f) => f.type === 'relb' || f.type === 'belb')).toBe(false);
      expect(Object.keys(c.counts).some((k) => k.startsWith('Take-off'))).toBe(false);
      const wall = (e.s.h ?? e.s.w) / 24, collar = c.F[name].par.L / 12;
      expect(fall.net).toBeCloseTo(10 - wall - collar, 6);
      /* the main is not cut short by the collar: only the unit's side and the reducer after the drop come off */
      const b = c.E.find((x) => x.duct === 'b')!;
      expect(e.net).toBeCloseTo(20 - 2.5, 6);
      /* the reducer after the drop starts past the collar's hole; the main under the hole is listed as the bigger size */
      const under = c.extra.filter((x) => x.duct === 'a').reduce((a, x) => a + x.len, 0);
      expect(b.tr[0].at).toBeCloseTo(fall.s.w / 24 + 0.25, 6);
      expect(under).toBeCloseTo(b.tr[0].at, 6);
      expect(b.net + under).toBeCloseTo(20 - b.tr.reduce((a, t) => a + t.L, 0), 6);
      expect(materials(p, c).some((r) => r[0].startsWith('Bottom collar on the main'))).toBe(true);
      expect(openEnds(p)).toEqual([]);
    }
  });
  it('dust: the Y, its elbow and the drop count in the pressure', () => {
    const p = job(true);
    p.items[2].cfm = 150; p.items[2].open = '3';
    const flat = job(true);
    flat.items[2].cfm = 150; flat.items[2].open = '3';
    delete flat.items[1].z;
    const c = calc(p), r = c.risers.find((v) => v.wye)!;
    expect(r).toBeDefined();
    expect(c.worst).toBeGreaterThan(calc(flat).worst + 0.9 * velocityPressure(400 / r.s.area) - 1e-9);
    expect(openEnds(p)).toEqual([]);
  });
  it('the example wood shop with a machine dropped off the main stays joined up in 3D', () => {
    const p = exampleDustShop();
    p.items.push({ id: 'j', type: 'out', x: 26, y: 8, cfm: 400, name: 'Jointer', open: '4', z: 3 });
    const c = calc(p);
    expect(c.risers.filter((r) => r.wye)).toHaveLength(1);
    expect(summarize(p, c).problems.map((q) => q.text).filter((t) => /Y branches meet|too short/.test(t))).toEqual([]);
    expect(openEnds(p)).toEqual([]);
  });
  it('an outlet on the run at the duct\'s own height gets its side opening listed', () => {
    const p = job(false);
    p.items[1].z = p.settings.ductElevation;
    const c = calc(p);
    expect(c.risers).toHaveLength(0);
    expect(Object.keys(c.counts).some((k) => k.startsWith('Outlet opening in the side'))).toBe(true);
  });
  it('a drop at the end of a run still turns down with an elbow', () => {
    const p = job(false);
    p.items[2].z = 3;
    const c = calc(p), end = c.risers.find((r) => r.x === 45)!;
    expect(end.collar ?? end.wye).toBeUndefined();
    expect(Object.keys(c.F).some((k) => k.startsWith('Round elbow'))).toBe(true);
    expect(openEnds(p)).toEqual([]);
  });
  it('the reducer to the port comes off the bottom of the pipe', () => {
    const p = job(false);
    p.items[1].open = '6';
    const c = calc(p), fall = c.risers.find((r) => r.collar)!;
    const red = Object.values(c.F).find((f) => f.type === 'cone')!;
    expect(fall.net).toBeCloseTo(10 - c.E[0].s.w / 24 - 0.5 - red.par.L / 12, 6);
  });
});
