import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { addDucts, itemAt, move, route, snapPoint, straighten } from '../../src/core/edit';
import { summarize } from '../../src/core/report';
import { newProject } from '../../src/core/schema';
import type { Project } from '../../src/core/types';

const unit = (): Project => ({ ...newProject('p', { length: 100, width: 60, shape: 'round' }), items: [{ id: 'u', type: 'unit', x: 10, y: 20, cfm: 500, name: '' }] });
const run = (p: Project, a: { x: number; y: number }, b: { x: number; y: number }) => addDucts(p, route(p, a, b));
const fittings = (p: Project) => Object.values(calc(p).F).map((f) => f.label);
const said = (p: Project) => summarize(p, calc(p)).problems.map((q) => q.text).join('\n');

describe('slips that would cost money', () => {
  it('a slightly crooked new run is drawn straight, with no false elbow', () => {
    const p = unit(), to = straighten(p, { x: 10, y: 20 }, { x: 70, y: 20 + 1 / 12 }, 0.5);
    expect(to).toEqual({ x: 70, y: 20 });
    expect(fittings(run(p, { x: 10, y: 20 }, to)).join()).not.toContain('elbow');
  });
  it('stopping just short of a duct end joins the end itself', () => {
    const p = run(unit(), { x: 10, y: 20 }, { x: 40, y: 20 });
    expect(snapPoint(p, { x: 39.75, y: 20.1 }, 0.5)).toEqual({ x: 40, y: 20 });
  });
  it('dragging an outlet a hair off line adds no jog', () => {
    const p = run(unit(), { x: 10, y: 20 }, { x: 40, y: 20 });
    p.items.push({ id: 'o', type: 'out', x: 40, y: 20, cfm: 500, name: '' });
    const next = move(p, { kind: 'item', id: 'o' }, 5, 0.25, 0.4);
    expect(next.ducts).toHaveLength(1);
    expect(next.items[1]).toMatchObject({ x: 45, y: 20 });
  });
  it('finds an item already on the spot, and warns about a stacked pair', () => {
    const p = unit();
    p.items.push({ id: 'a', type: 'out', x: 40, y: 20, cfm: 250, name: '' });
    expect(itemAt(p, 'out', { x: 40.2, y: 20 }, 0.5)?.id).toBe('a');
    expect(said(p)).not.toContain('counted twice');
    p.items.push({ id: 'b', type: 'out', x: 40, y: 20, cfm: 250, name: '' });
    expect(said(p)).toContain('counted twice');
  });
  it('warns when the job pokes outside the building or a fitting has no pattern', () => {
    const p = run(unit(), { x: 10, y: 20 }, { x: 70, y: 20 });
    expect(said(p)).not.toContain('outside the building');
    p.settings.length = 30;
    /* duct is allowed out there; an outlet left out there is not */
    expect(said(p)).not.toContain('outside the building');
    p.items.push({ id: 'far', type: 'out', x: 70, y: 20, cfm: 100, name: '' });
    expect(said(p)).toContain('outside the building');
    const q = run(run(unit(), { x: 10, y: 20 }, { x: 40, y: 20 }), { x: 25, y: 20 }, { x: 25, y: 34 });
    q.ducts[0].size = '8'; q.ducts[1].size = '30';
    expect(said(q)).toContain('cannot be drawn');
  });
});
