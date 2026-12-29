import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { materialCsv } from '../../src/core/csv';
import { metalSheet, viewSheet } from '../../src/core/draw';
import { dxfShapes } from '../../src/core/dxf';
import { make } from '../../src/core/fittings';
import { SHEET_WIDTH, nest } from '../../src/core/nest';
import { pdf } from '../../src/core/pdf';
import { jobFittings } from '../../src/core/report';
import { exampleShop } from '../../src/core/sample';
import { newProject, readProject, writeProject } from '../../src/core/schema';

const none = { seam: 0, end: 0 };

describe('added fittings', () => {
  it('lays out offsets and caps to the size asked for', () => {
    expect(make('boff', { W: 20, H: 14, O: 8, L: 30 }, none).area).toBeGreaterThan(2 * 20 * 30);
    expect(make('bcap', { W: 20, H: 14 }, none).area).toBeCloseTo(280, 6);
    expect(make('bcap', { W: 20, H: 14 }, { seam: 0.5, end: 1 }).P[0].w).toBeCloseTo(22, 6);
    const off = make('roff', { D: 14, O: 10, L: 36, R: 14, g: 3 }, none);
    const straight = off.P.find((p) => p.name === 'Straight between')!;
    expect(straight.w).toBeCloseTo(Math.PI * 14, 6);
    expect(() => make('roff', { D: 14, O: 80, L: 20, R: 14, g: 3 }, none)).toThrow(/Too much offset/);
    expect(() => make('tapx', { D: 10, W: 8, H: 12, L: 6 }, none)).toThrow(/wider than the main/);
  });
  it('draws end caps and square-on-round branches on the plan', () => {
    const p = newProject('c', { shape: 'round' });
    p.items = [{ id: 'u', type: 'unit', x: 0, y: 10, cfm: 1000, name: '' }, { id: 'o', type: 'out', x: 20, y: 30, cfm: 1000, name: '' }];
    p.ducts = [{ id: 'a', x1: 0, y1: 10, x2: 40, y2: 10 }, { id: 'b', x1: 20, y1: 10, x2: 20, y2: 30, shape: 'rect' }];
    const types = Object.values(calc(p).F).map((f) => f.type);
    expect(types).toContain('rcap');
    expect(types).toContain('tapx');
    expect(jobFittings(p).filter((q) => q.err)).toEqual([]);
  });
  it('changes blanks for metal thickness only when switched on', () => {
    const on = { ...none, gauge: 24, bendOn: true, kFactor: 0.45, bendRadius: 0.06 };
    expect(make('pipe', { D: 14, L: 60 }, on).P[0].w).toBeCloseTo(Math.PI * (14 + 2 * 0.45 * 0.028), 6);
    const per = (Math.PI / 2) * (0.06 + 0.45 * 0.028) - 2 * 0.06;
    expect(make('box', { W: 20, H: 14, L: 60 }, on).P[0].w).toBeCloseTo(68 + 4 * per, 6);
    expect(make('box', { W: 20, H: 14, L: 60 }, { ...on, bendOn: false }).P[0].w).toBe(68);
    expect(make('box', { W: 20, H: 14, L: 60 }, on).K.some(([k, v]) => k === 'Bend allowance' && v.includes('K-factor 0.45'))).toBe(true);
  });
});

describe('sheet layout', () => {
  const p = exampleShop(), list = jobFittings(p);
  it.each([96, 120])('puts every piece on a 4 ft by %d in sheet without overlap', (length) => {
    const l = nest(list, length);
    const wanted = list.reduce((a, q) => a + q.qty * q.b!.P.reduce((n, x) => n + (x.hole ? 0 : x.qty), 0), 0);
    expect(l.sheets.flat().length).toBe(wanted);
    expect(l.tooBig).toEqual([]);
    expect(l.waste).toBeGreaterThan(0);
    expect(l.waste).toBeLessThan(1);
    for (const sheet of l.sheets) {
      for (const q of sheet) for (const [x, y] of q.cut) {
        expect(x).toBeGreaterThanOrEqual(-1e-6); expect(x).toBeLessThanOrEqual(length + 1e-6);
        expect(y).toBeGreaterThanOrEqual(-1e-6); expect(y).toBeLessThanOrEqual(SHEET_WIDTH + 1e-6);
      }
      sheet.forEach((a, i) => sheet.slice(i + 1).forEach((b) => expect(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6).toBe(true)));
    }
    expect(dxfShapes(l.sheets.flat())).toContain('POLYLINE');
    expect(metalSheet(l, 0, 24).length).toBeGreaterThan(3);
  });
  it('names a piece that is bigger than a sheet', () => {
    const big = jobFittings({ ...p, extraFittings: [{ id: 'x', type: 'pipe', name: 'Stack', qty: 1, par: { D: 40, L: 130 } }] });
    expect(nest(big, 120).tooBig[0]).toContain('Stack');
  });
});

describe('job exports', () => {
  it('draws the 3D page into the PDF', () => {
    const p = exampleShop(), ops = viewSheet(p, calc(p), '2026-12-29');
    expect(ops.filter((o) => 'p' in o && o.s === 'solid').length).toBeGreaterThan(500);
    expect(ops.every((o) => ('p' in o ? o.p.flat() : [o.x, o.y]).every((v) => v >= 0 && v <= 792))).toBe(true);
    expect(pdf([ops]).length).toBeGreaterThan(10000);
  });
  it('writes a CSV that a spreadsheet cannot run as formulas', () => {
    expect(materialCsv([['=HYPERLINK("x")', '2', '']])).toBe('﻿"Item","Amount","Weight"\r\n"\'=HYPERLINK(""x"")","2",""\r\n');
  });
});

describe('floor plan picture in the file', () => {
  const background = { data: 'data:image/png;base64,iVBORw0KGgo=', w: 100, h: 50, x: 0, y: 0, ftPerPx: 0.5, fade: 0.6 };
  it('keeps the picture and refuses one that points somewhere else', () => {
    const p = { ...exampleShop(), background };
    expect(readProject(writeProject(p)).background).toEqual(background);
    expect(() => readProject(JSON.stringify({ ...p, background: { ...background, data: 'https://example.com/x.png' } }))).toThrow(/damaged/);
  });
});
