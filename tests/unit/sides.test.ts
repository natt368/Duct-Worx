import { parseFeet } from '../../src/core/format';
import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { addDucts, addOpening, move, newRun, snapPoint } from '../../src/core/edit';
import { jobFittings, materials, summarize } from '../../src/core/report';
import { exampleDustShop } from '../../src/core/sample';
import { readProject, writeProject } from '../../src/core/schema';
import { solids } from '../../src/core/solid';
import type { Project } from '../../src/core/types';

const unitAt = (p: Project) => p.items.find((i) => i.type === 'unit')!;
/** A discharge from the example shop's collector, straight out through the left wall. */
const piped = (size?: string) => {
  let p = exampleDustShop();
  const u = unitAt(p);
  if (size) u.out = size;
  p = addDucts(p, newRun(p, { x: u.x, y: u.y }, { x: -6, y: u.y }), { second: true });
  return p;
};

describe('the unit’s second connection', () => {
  it('runs all of the collector’s air out of its outlet without touching the inlet side', () => {
    const before = exampleDustShop(), p = piped('8'), c = calc(p);
    expect(readProject(writeProject(p)).ducts.filter((d) => d.second)).toHaveLength(1);
    const out = c.E.filter((e) => e.second);
    expect(out.map((e) => [e.s.t, e.q, e.used])).toEqual([['8"', 1200, 1]]);
    expect(out[0].net).toBeCloseTo(10 - 2.5, 6);
    expect(summarize(p, c).problems).toEqual([]);
    expect(summarize(p, c).delivered).toBe(summarize(before, calc(before)).delivered);
    /* everything on the inlet side is as it was */
    const names = (x: Project) => jobFittings(x).map((f) => `${f.qty} ${f.label}`);
    expect(names(p)).toEqual(names(before));
    expect(materials(p, c).join()).toContain('8" duct');
    for (const q of solids(p, c)) expect(q.positions.every(Number.isFinite)).toBe(true);
  });

  it('carries on around a corner on the same side, with its elbow, and keeps its side when moved', () => {
    let p = piped();
    p = addDucts(p, newRun(p, { x: -6, y: 8 }, { x: -6, y: 20 }));
    expect(p.ducts.filter((d) => d.second)).toHaveLength(2);
    expect(jobFittings(p).some((f) => f.type === 'relb')).toBe(true);
    const moved = move(p, { kind: 'duct', id: p.ducts.at(-1)!.id }, -2, 0, 0.5);
    expect(moved.ducts.filter((d) => d.second)).toHaveLength(2);
    expect(calc(moved).E.every((e) => e.used)).toBe(true);
  });

  it('takes a height, and climbs from the collector to it', () => {
    let p = exampleDustShop();
    unitAt(p).z = 3;
    p = addDucts(p, newRun(p, { x: 4, y: 8 }, { x: 4, y: 0 }), { second: true, z: 14 });
    const c = calc(p);
    expect(c.risers.some((r) => r.z1 === 14)).toBe(true);
  });
});

describe('a run not yet joined to the unit', () => {
  it('still gets its elbow and its Y, with no caps, and is still flagged', () => {
    const p = exampleDustShop();
    p.items = [];
    p.ducts = [
      { id: 'm', x1: 5, y1: 10, x2: 35, y2: 10 },
      { id: 'br', x1: 20, y1: 10, x2: 28, y2: 18 },
      { id: 'up', x1: 35, y1: 10, x2: 35, y2: 24 },
    ];
    const c = calc(p), names = jobFittings(p).map((f) => f.type);
    expect(names).toContain('wye');
    expect(names).toContain('relb');
    expect(names).not.toContain('rcap');
    expect(c.E.every((e) => !e.used)).toBe(true);
    expect(c.risers).toEqual([]);
    expect(summarize(p, c).problems.map((x) => x.text).join()).toMatch(/carry no air/);
    for (const q of solids(p, c)) expect(q.positions.every(Number.isFinite)).toBe(true);
  });
});

describe('duct outside the walls', () => {
  it('can be drawn and dragged there, and is never pulled onto a wall', () => {
    const p = exampleDustShop();
    expect(snapPoint(p, { x: 20, y: -0.75 }, 0.5).y).toBe(-0.75);
    expect(snapPoint(p, { x: 48.5, y: 12 }, 0.5).x).toBe(48.5);
    expect(snapPoint(p, { x: 20, y: -6 }, 0.5).y).toBe(-6);
    expect(snapPoint(p, { x: 55, y: 35 }, 0.5)).toEqual({ x: 55, y: 35 });
    const q = addDucts(p, newRun(p, { x: 42, y: 8 }, { x: 56, y: 8 }));
    expect(calc(q).E.some((e) => e.b.x === 56 || e.a.x === 56)).toBe(true);
    expect(summarize(q, calc(q)).problems.map((x) => x.text).join()).not.toContain('outside the building');
    const moved = move(q, { kind: 'duct', id: q.ducts.at(-1)!.id }, 0, -14, 0.5);
    expect(Math.min(...moved.ducts.map((d) => d.y1))).toBeLessThan(0);
  });
});

describe('mistakes found on review', () => {
  it('never counts an unconnected outlet as fed', () => {
    const p = exampleDustShop();
    p.ducts = p.ducts.map((d, i) => (i === 0 ? { ...d, x1: 10 } : d));
    const c = calc(p);
    expect(summarize(p, c).problems.map((x) => x.text).join()).toMatch(/not connected/);
    expect(summarize(p, c).delivered).toBe(0);
  });
  it('gives each collector’s outlet its own size and air', () => {
    const p = exampleDustShop();
    p.ducts = [];
    p.items = [
      { id: 'a', type: 'unit', x: 10, y: 10, cfm: 4000, name: '', out: '12' },
      { id: 'b', type: 'unit', x: 30, y: 10, cfm: 1000, name: '', out: '6' },
    ];
    p.ducts = [
      { id: 'x', x1: 10, y1: 10, x2: 10, y2: 0, second: true },
      { id: 'y', x1: 30, y1: 10, x2: 30, y2: 0, second: true },
      { id: 'stray', x1: 20, y1: 20, x2: 26, y2: 20, second: true },
    ];
    const got = calc(p).E.filter((e) => e.second && e.used).map((e) => [e.duct, e.s.t, e.q]);
    expect(got).toEqual([['x', '12"', 4000], ['y', '6"', 1000]]);
  });
  it('joins a run drawn on the other side to the connection picked', () => {
    let p = exampleDustShop();
    p = addDucts(p, [{ x1: 4, y1: 20, x2: 16, y2: 20 }]);
    p = addDucts(p, newRun(p, { x: 4, y: 8 }, { x: 4, y: 20 }), { second: true });
    expect(p.ducts.filter((d) => d.second)).toHaveLength(2);
    expect(calc(p).E.filter((e) => e.second).every((e) => e.used)).toBe(true);
  });
  it('warns when the outlet duct lies along the inlet duct', () => {
    const p = addDucts(exampleDustShop(), [{ x1: 4, y1: 8, x2: 10, y2: 8 }], { second: true });
    expect(summarize(p, calc(p)).problems.length).toBeGreaterThan(0);
  });
});

describe('second review round', () => {
  it('lists one adapter for two runs on one collector inlet, not two reducers', () => {
    let p = exampleDustShop();
    p = addDucts(p, newRun(p, { x: 4, y: 8 }, { x: 4, y: 26 }));
    p.items.push({ id: 'pl', type: 'out', x: 4, y: 26, cfm: 600, name: 'Planer', open: '5' });
    const c = calc(p);
    expect(Object.keys(c.counts).filter((k) => k.startsWith('Collector inlet adapter'))).toEqual(['Collector inlet adapter, 6" to 4" + 5"']);
    expect(jobFittings(p, c).filter((f) => f.type === 'cone' && f.label.includes('6"'))).toEqual([]);
  });
  it('keeps a door on its wall when it is dragged past the corner', () => {
    const p = exampleDustShop();
    const r = addOpening(p, { x: 40, y: -2 }, 'overhead');
    const d = move(r.p, { kind: 'opening', id: r.id }, 30, 0, 0.5).openings.at(-1)!;
    const along = d.vertical ? d.y : d.x, wall = d.vertical ? p.settings.width : p.settings.length;
    expect(along - d.width / 2).toBeGreaterThanOrEqual(0);
    expect(along + d.width / 2).toBeLessThanOrEqual(wall);
  });
});

describe('a collector outside', () => {
  it('draws duct along the outside of the wall without pulling it onto the wall', () => {
    let p = exampleDustShop();
    p.items = p.items.map((i) => (i.type === 'unit' ? { ...i, x: 10, y: -4 } : i));
    p.ducts = [];
    p = addDucts(p, newRun(p, { x: 10, y: -4 }, snapPoint(p, { x: 10, y: -0.75 }, 0.5)));
    p = addDucts(p, newRun(p, { x: 10, y: -0.75 }, snapPoint(p, { x: 30, y: -0.75 }, 0.5)));
    expect(p.ducts.map((d) => [d.y1, d.y2])).toEqual([[-4, -0.75], [-0.75, -0.75]]);
  });
});

describe('collector size, notes, connections and joint length', () => {
  it('starts each duct at the side of the collector it leaves by, whatever its size', () => {
    let p = exampleDustShop();
    p.items = p.items.map((i) => (i.type === 'unit' ? { ...i, w: 4, d: 10 } : i));
    p = addDucts(p, newRun(p, { x: 4, y: 8 }, { x: 4, y: 26 }));
    p.items.push({ id: 'pl', type: 'out', x: 4, y: 26, cfm: 600, name: 'Planer', open: '6' });
    const c = calc(p), from = (x: number, y: number) => c.E.find((e) => e.from && e.from.x === 4 && e.from.y === 8 && e.end.x === x && e.end.y === y)!;
    /* to the right leaves the 4 ft wide side 2 ft out; down leaves the 10 ft deep side 5 ft out */
    expect(from(10, 8).t0).toBeCloseTo(2, 6);
    expect(from(4, 26).t0).toBeCloseTo(5, 6);
    /* a tap anywhere on the housing is the collector */
    expect(snapPoint(p, { x: 5.5, y: 12 }, 0.2)).toEqual({ x: 4, y: 8 });
  });
  it('keeps notes and the new connection types in the file and on the material list', () => {
    const p = exampleDustShop(), first = Object.keys(calc(p).F)[0];
    p.notes = { [first]: 'Seal with mastic' };
    p.joins = { [first]: 'Drawband' };
    p.settings.joint = 10;
    const back = readProject(writeProject(p));
    expect(back.notes?.[first]).toBe('Seal with mastic');
    expect(back.joins?.[first]).toBe('Drawband');
    const rows = materials(back, calc(back));
    expect(rows.find((r) => r[0].startsWith(first))![0]).toBe(`${first}, drawband. Note: Seal with mastic`);
    expect(rows[0][1]).toMatch(/× 10 ft joints\)$/);
  });
  it('counts straight duct in 10 ft lengths, cutting short pieces from shared lengths', () => {
    const p = exampleDustShop(), c = calc(p);
    const m = materials(p, c)[0][1].match(/^(.+) \((\d+) × 10 ft joints\)$/)!;
    const feet = parseFeet(m[1])!, n = +m[2];
    expect(n).toBeGreaterThanOrEqual(Math.ceil(feet / 10));
    expect(n).toBeLessThanOrEqual(Math.ceil(feet / 10) + 2);
    p.settings.joint = 5;
    expect(materials(p, calc(p))[0][1]).toContain('× 5 ft joints');
  });

});
