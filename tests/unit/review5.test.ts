import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { splitAir } from '../../src/core/edit';
import { materials } from '../../src/core/report';
import { newProject } from '../../src/core/schema';
import { feet } from '../../src/core/format';

/** A 1000 CFM unit at (5, 10), a 16" main to (45, 10) and a 14" branch at x = 25 running off toward y = 30. */
const tee = (branchZ?: number) => {
  const p = newProject('t', { shape: 'round', length: 60, width: 40 });
  p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 1000, name: '' });
  p.items.push({ id: 'o', type: 'out', x: 45, y: 10, cfm: 500, name: '' }, { id: 'o2', type: 'out', x: 25, y: 30, cfm: 500, name: '' });
  p.ducts.push({ id: 'a', x1: 5, y1: 10, x2: 25, y2: 10 }, { id: 'a2', x1: 25, y1: 10, x2: 45, y2: 10 });
  p.ducts.push({ id: 'b', x1: 25, y1: 10, x2: 25, y2: 30, ...(branchZ !== undefined && { z: branchZ }) });
  return p;
};

describe('a branch that leaves a main and climbs to another height', () => {
  it('takes both riser elbows off the level branch, as well as the tap', () => {
    /* main at 13 ft, branch up at 18 ft: tap out of the side, elbow up, riser, elbow level */
    const c = calc(tee(18)), b = c.E.find((e) => e.duct === 'b')!;
    expect(b.s.t).toBe('14"');
    const tap = c.F['Round branch, 14" on 16"'].par, elbow = c.F['Round elbow, 14"'];
    expect(elbow.qty).toBe(2);
    /* by hand: main radius 8" + 6" collar + two 21" elbow reaches = 56" = 4' 8" from the main's centre line */
    const reach = 8 / 12 + tap.L / 12 + 2 * (elbow.par.R / 12);
    expect(reach).toBeCloseTo(56 / 12, 9);
    expect(b.t0).toBeCloseTo(reach, 9);
    expect(b.net).toBeCloseTo(20 - 56 / 12, 9);
    /* the riser between the elbows: 5 ft less the two 21" elbow rises = 18" */
    const r = c.risers.find((v) => v.duct === 'b')!;
    expect(r.net).toBeCloseTo(1.5, 9);
    /* laid end to end the pieces fill the 20 ft run and the 5 ft climb exactly */
    expect(8 / 12 + tap.L / 12 + 1.75 + b.net + 1.75).toBeCloseTo(20, 9);
    expect(1.75 + r.net + 1.75).toBeCloseTo(5, 9);
  });
  it('a level branch is unchanged: only the tap comes off', () => {
    const c = calc(tee()), b = c.E.find((e) => e.duct === 'b')!;
    expect(b.t0).toBeCloseTo(8 / 12 + 0.5, 9);
  });
});

describe('a drop collar where the main gets smaller right after it', () => {
  /* a 16" main with a 500 CFM drop at x = 25 to a 10" register at 9 ft, then 14" on to the last outlet */
  const job = () => {
    const p = newProject('t', { shape: 'round', length: 60, width: 40 });
    p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 1000, name: '' }, { id: 'o', type: 'out', x: 45, y: 10, cfm: 500, name: '' });
    p.items.push({ id: 'd', type: 'out', x: 25, y: 10, cfm: 500, name: '', z: 9, open: '10' });
    p.ducts.push({ id: 'a', x1: 5, y1: 10, x2: 45, y2: 10 });
    return p;
  };
  it('puts the reducer past the collar hole, not under it', () => {
    const c = calc(job()), down = c.E.filter((e) => e.duct === 'a')[1];
    expect(down.s.t).toBe('14"');
    /* the 14" collar's hole reaches 7" past the drop; the reducer starts 3" past that: 10" */
    expect(down.tr[0].at).toBeCloseTo(10 / 12, 9);
    expect(down.t0).toBeCloseTo(10 / 12 + 1, 9);
    /* that 10" of main under the hole is 16" duct */
    expect(c.extra).toEqual([expect.objectContaining({ len: expect.closeTo(10 / 12, 9), duct: 'a' })]);
    expect(c.extra[0].s.t).toBe('16"');
  });
  it('lists the same total of straight duct as the drawing, 16" up to the reducer and 14" after it', () => {
    const p = job(), rows = materials(p, calc(p));
    /* 16": 20 ft less the 2.5 ft unit side, plus 10" under the collar = 18' 4"; 14": 20 ft less 10" and the 12" reducer, plus the 1' 10" drop */
    expect(rows.find((r) => r[0] === '16" duct')?.[1]).toBe(`18' 4" (2 × 10 ft joints)`);
    expect(rows.find((r) => r[0] === '14" duct')?.[1]).toBe(`20' (2 × 10 ft joints)`);
  });
});

describe('splitting the unit air over the outlets', () => {
  it('leaves the grilles on an exhaust fan\'s duct alone', () => {
    const p = newProject('t', { shape: 'round', length: 60, width: 40 });
    p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 1000, name: '' });
    p.items.push({ id: 'o1', type: 'out', x: 25, y: 10, cfm: 100, name: '' }, { id: 'o2', type: 'out', x: 45, y: 10, cfm: 100, name: '' });
    p.ducts.push({ id: 'a', x1: 5, y1: 10, x2: 45, y2: 10 });
    /* a ducted exhaust fan pulling 600 CFM from one grille */
    p.items.push({ id: 'f', type: 'fan', x: 5, y: 30, cfm: 600, name: '' }, { id: 'g', type: 'out', x: 30, y: 30, cfm: 600, name: '' });
    p.ducts.push({ id: 'x', x1: 5, y1: 30, x2: 30, y2: 30 });
    const q = splitAir(p), cfm = (id: string) => q.items.find((i) => i.id === id)!.cfm;
    /* 1000 CFM over the two supply outlets, not over three */
    expect([cfm('o1'), cfm('o2'), cfm('g')]).toEqual([500, 500, 600]);
  });
});

it('a length that rounds to nothing is not shown with a minus sign', () => {
  expect(feet(-0.001)).toBe("0'");
  expect(feet(-1.5)).toBe(`-1' 6"`);
});
