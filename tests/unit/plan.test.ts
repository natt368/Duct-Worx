import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { fittingSheet, materialSheets, planSheet } from '../../src/core/draw';
import { addDucts, dragEnd, move, resizeBuilding, route } from '../../src/core/edit';
import { pdf } from '../../src/core/pdf';
import { jobFittings, materials, summarize } from '../../src/core/report';
import { exampleShop } from '../../src/core/sample';
import { newProject, readProject, writeProject } from '../../src/core/schema';
import { prototype } from './prototype';

const protoFile = () => {
  const p = exampleShop(), s = p.settings;
  p.items = p.items.map(({ z: _, ...i }) => i);
  p.rooms = p.rooms.map(({ use: _u, ceiling: _c, ...r }) => r);
  return {
    set: { w: s.length, h: s.width, shape: s.shape, tall: 14, fr: 0.08, vel: 1200, tout: -35, tin: 18, seam: 0.5, end: 1, ga: '24' },
    rooms: p.rooms.map(({ id: _, ...r }) => r),
    ducts: p.ducts.map(({ id: _, ...d }) => d),
    items: p.items.map(({ id: _, type, ...i }) => ({ t: type, ...i })),
    shop: [{ type: 'cone', name: 'Spare', qty: 2, par: { A: 16, B: 12 } }],
    fo: {},
  };
};

describe('airflow', () => {
  it('matches the prototype on the example job, round and rectangular', () => {
    const old = prototype();
    for (const shape of ['round', 'rect'] as const) {
      const file = protoFile();
      file.set.shape = shape;
      const a = calc(readProject(JSON.stringify(file)));
      const b = old.calc({ ...file, fo: {} });
      expect(a.worst).toBeCloseTo(b.worst, 12);
      expect(a.E.map((e) => [e.s.t, e.q, e.net, e.poly])).toEqual(b.E.map((e: any) => [e.s.t, e.q, e.net, e.poly]));
      expect(Object.values(a.F).map((f) => [f.label, f.qty, f.par])).toEqual(Object.values<any>(b.F).map((f) => [f.label, f.qty, f.par]));
      expect(a.counts).toEqual(b.fit);
      expect(a.shapes).toEqual(b.shapes);
    }
  });
  it('flags a loop and an unconnected outlet', () => {
    let p = newProject('t');
    p.items = [{ id: 'u', type: 'unit', x: 0, y: 0, cfm: 1000, name: '' }, { id: 'o', type: 'out', x: 40, y: 40, cfm: 500, name: '' }];
    p = addDucts(p, [...route(p, { x: 0, y: 0 }, { x: 10, y: 10 }, 'x'), ...route(p, { x: 0, y: 0 }, { x: 10, y: 10 }, 'y')]);
    const s = summarize(p, calc(p));
    expect(s.problems.some((q) => q.text.includes('loop'))).toBe(true);
    expect(s.problems.find((q) => q.text.includes('not connected'))?.targets).toEqual([{ kind: 'item', id: 'o' }]);
  });
});

describe('editing', () => {
  it('stretches connected duct when a run or an outlet moves', () => {
    const p = exampleShop(), main = p.ducts[0];
    const moved = move(p, { kind: 'duct', id: main.id }, 0, 4, 1);
    expect(moved.items.find((i) => i.type === 'unit')!.y).toBe(20);
    expect(summarize(moved, calc(moved)).delivered).toBe(4000);
    const outlet = p.items[1];
    const bent = move(p, { kind: 'item', id: outlet.id }, 3, -2, 1);
    expect(summarize(bent, calc(bent)).delivered).toBe(4000);
    expect(bent.ducts.length).toBe(p.ducts.length + 1);
  });
  it('drags one end along its own line only', () => {
    const p = exampleShop(), d = p.ducts[1];
    const q = dragEnd(p, d.id, 1, { x: 60, y: 45 }, 0.1).ducts[1];
    expect([q.x1, q.x2, q.y2]).toEqual([72, 72, 45]);
  });
});

describe('project files', () => {
  it('writes and reads back identically', () => {
    const p = exampleShop();
    expect(readProject(writeProject(p))).toEqual(p);
  });
  it('opens prototype files', () => {
    const p = readProject(JSON.stringify(protoFile()), 'Old job');
    expect(p.name).toBe('Old job');
    expect(p.items.length).toBe(10);
    expect(p.extraFittings[0].name).toBe('Spare');
    expect(summarize(p, calc(p)).delivered).toBe(4000);
  });
  it.each([
    ['not json', /damaged/],
    ['{"app":"Other"}', /not a DUCT WORX/],
    [JSON.stringify({ ...exampleShop(), version: 9 }), /newer/],
    [JSON.stringify({ ...exampleShop(), ducts: [{ id: 'x', x1: 'a' }] }), /damaged/],
    [writeProject(exampleShop()).slice(0, 200), /damaged/],
  ])('gives a clear message for a bad file %#', (text, message) => {
    expect(() => readProject(text)).toThrow(message);
  });
});

describe('job PDF', () => {
  it('has the safety wording on every page', () => {
    const p = exampleShop(), c = calc(p);
    const pages = [planSheet(p, c, '2026-12-29'), ...materialSheets(materials(p, c)), ...jobFittings(p, c).flatMap((q) => (q.b ? [fittingSheet({ ...q, b: q.b }, p, '2026-12-29')] : []))];
    for (const page of pages) expect(page.some((o) => 't' in o && o.t.includes('mechanical contractor or engineer'))).toBe(true);
    const out = new TextDecoder('latin1').decode(pdf(pages));
    expect(out.startsWith('%PDF-1.4')).toBe(true);
    expect(out).toContain(`/Count ${pages.length}`);
  });
});

describe('dragging the building outline', () => {
  it('moves the walls while the picture and everything drawn stay put', () => {
    const p = newProject('p', { length: 40, width: 30 });
    p.background = { data: 'data:image/png;base64,AAAA', w: 100, h: 100, x: 0, y: 0, ftPerPx: 0.4, fade: 0.6 };
    p.items = [{ id: 'o', type: 'out', x: 20, y: 10, cfm: 500, name: '' }];
    p.ducts = [{ id: 'd', x1: 5, y1: 10, x2: 20, y2: 10 }];
    p.openings = [{ id: 'w', name: '', x: 40, y: 12, width: 3, vertical: true }];
    const r = resizeBuilding(p, -5, 2, 50, 30);
    expect([r.p.settings.length, r.p.settings.width]).toEqual([55, 28]);
    expect([r.p.items[0].x, r.p.items[0].y, r.p.background!.x, r.p.background!.y]).toEqual([25, 8, 5, -2]);
    expect([r.p.ducts[0].x1, r.p.ducts[0].y1]).toEqual([10, 8]);
    expect([r.p.openings[0].x, r.p.openings[0].y]).toEqual([55, 10]);
  });
  it('stops at the smallest size without sliding the other wall', () => {
    const r = resizeBuilding(newProject('p', { length: 40, width: 30 }), 38, 0, 40, 30);
    expect([r.p.settings.length, r.left]).toEqual([10, 30]);
  });
});
