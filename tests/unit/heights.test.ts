import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { move, resizeRoom } from '../../src/core/edit';
import { clashes, materials, roomAir, summarize } from '../../src/core/report';
import { newProject, readProject, writeProject } from '../../src/core/schema';
import type { Project } from '../../src/core/types';

const job = (): Project => {
  const p = newProject('h', { shape: 'round' });
  p.items = [{ id: 'u', type: 'unit', x: 0, y: 10, cfm: 1000, name: '' }, { id: 'o', type: 'out', x: 40, y: 10, cfm: 1000, name: '' }];
  p.ducts = [{ id: 'a', x1: 0, y1: 10, x2: 20, y2: 10 }, { id: 'b', x1: 20, y1: 10, x2: 40, y2: 10 }];
  return p;
};
const length = (p: Project) => summarize(p, calc(p)).ductLength;

describe('heights', () => {
  it('counts a drop to an outlet in length, pressure, fittings and materials', () => {
    const flat = job(), low = job();
    low.items[1].z = 8;
    const c = calc(low);
    expect(c.risers).toHaveLength(1);
    expect(length(low)).toBeCloseTo(length(flat) + 1, 6); /* 5 ft drop, less 2 ft of elbow off each leg */
    expect(c.worst).toBeGreaterThan(calc(flat).worst);
    expect(Object.keys(c.F).some((k) => k.startsWith('Round elbow'))).toBe(true);
    expect(materials(low, c).some((r) => r[0].startsWith('Round elbow'))).toBe(true);
  });
  it('puts a riser with two elbows between ducts at different heights', () => {
    const p = job();
    p.ducts[1].z = 9;
    const c = calc(p);
    expect(c.risers.map((r) => [r.z0, r.z1])).toEqual([[13, 9]]);
    expect(Object.values(c.F).find((f) => f.type === 'relb')!.qty).toBe(2);
    expect(summarize(p, c).delivered).toBe(1000);
    expect(summarize(p, c).problems).toEqual(expect.not.arrayContaining([expect.objectContaining({ text: expect.stringContaining('run into') })]));
  });
  it('warns about ducts through the ceiling and ducts that collide', () => {
    const p = job();
    p.ducts[0].z = 16;
    expect(summarize(p, calc(p)).problems.some((q) => q.text.includes('above the ceiling'))).toBe(true);
    const q = job();
    q.ducts.push({ id: 'x', x1: 10, y1: 0, x2: 10, y2: 30 });
    expect(clashes(calc(q))).toEqual([['a', 'x']]);
    q.ducts[2].z = 8;
    expect(clashes(calc(q))).toEqual([]);
  });
});

describe('rooms', () => {
  it('works out a target from air changes and flags a short room', () => {
    const p = job();
    p.rooms = [{ id: 'r', name: 'Bay', x: 30, y: 0, w: 20, h: 30, ceiling: 12, ach: 10 }];
    const a = roomAir(p, calc(p), p.rooms[0]);
    expect([a.area, a.volume, a.target, a.supplied, a.short]).toEqual([600, 7200, 1200, 1000, true]);
    expect(summarize(p, calc(p)).problems.find((x) => x.text.startsWith('Bay'))!.targets).toEqual([{ kind: 'room', id: 'r' }]);
  });
  it('snaps to walls and other rooms when moved or resized', () => {
    const p = job();
    p.rooms = [{ id: 'r', name: '', x: 20, y: 20, w: 10, h: 10 }, { id: 's', name: '', x: 40, y: 20, w: 10, h: 10 }];
    expect(move(p, { kind: 'room', id: 'r' }, 9.5, 0, 1).rooms[0].x).toBe(30);
    expect(move(p, { kind: 'room', id: 'r' }, -19.5, 0, 1).rooms[0].x).toBe(0);
    expect(resizeRoom(p, 'r', 2, { x: 39.5, y: 49.5 }, 1).rooms[0]).toMatchObject({ w: 20, h: 30 });
  });
});

describe('old files', () => {
  it('opens a version 1 file and saves it as the current version', () => {
    const v1 = { ...job(), version: 1 };
    const p = readProject(JSON.stringify(v1));
    expect(p.version).toBe(3);
    expect(readProject(writeProject(p))).toEqual(p);
  });
});
