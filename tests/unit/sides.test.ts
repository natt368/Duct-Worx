import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { addDucts, move, newRun, snapPoint } from '../../src/core/edit';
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
  it('can be drawn and dragged there, while a tap just outside still means the wall', () => {
    const p = exampleDustShop();
    expect(snapPoint(p, { x: 20, y: -0.6 }, 0.5).y).toBe(0);
    expect(snapPoint(p, { x: 20, y: -6 }, 0.5).y).toBe(-6);
    expect(snapPoint(p, { x: 55, y: 35 }, 0.5)).toEqual({ x: 55, y: 35 });
    const q = addDucts(p, newRun(p, { x: 42, y: 8 }, { x: 56, y: 8 }));
    expect(calc(q).E.some((e) => e.b.x === 56 || e.a.x === 56)).toBe(true);
    expect(summarize(q, calc(q)).problems.map((x) => x.text).join()).not.toContain('outside the building');
    const moved = move(q, { kind: 'duct', id: q.ducts.at(-1)!.id }, 0, -14, 0.5);
    expect(Math.min(...moved.ducts.map((d) => d.y1))).toBeLessThan(0);
  });
});
