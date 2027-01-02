import { afterEach, describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { materialSheets } from '../../src/core/draw';
import { addOpening } from '../../src/core/edit';
import { feet, parseFeet, setInches } from '../../src/core/format';
import { materials, summarize } from '../../src/core/report';
import { newProject, readProject, writeProject } from '../../src/core/schema';
import { friction } from '../../src/core/sizing';
import { solids } from '../../src/core/solid';
import { DAMPER_LEN, DUST, dustBin, type Project } from '../../src/core/types';
import { openEnds } from './joints';

/** A unit at (5, 10) and one straight round run along y = 10 in pieces, ending at an outlet. */
const job = (pieces: number[], cfm = 800, dust = false): Project => {
  const p = newProject('t', dust ? { ...DUST, length: 60, width: 30 } : { shape: 'round', length: 60, width: 30 });
  p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm, name: '' });
  let x = 5;
  pieces.forEach((len, i) => { p.ducts.push({ id: 'd' + i, x1: x, y1: 10, x2: x + len, y2: 10 }); x += len; });
  p.items.push({ id: 'o', type: 'out', x, y: 10, cfm, name: '', ...(dust && { open: '6' }) });
  return p;
};
const row = (p: Project, start: string) => materials(p, calc(p)).find((r) => r[0].startsWith(start));
const pipe = (p: Project) => parseFeet(materials(p, calc(p)).find((r) => / duct$/.test(r[0]))![1].replace(/ \(.*/, ''))!;
const problems = (p: Project) => summarize(p, calc(p)).problems.map((w) => w.text).join('\n');

afterEach(() => setInches(false));

describe('fire damper', () => {
  it('sits on a straight duct, is listed, and its 16" sleeve comes off the pipe', () => {
    const plain = job([40]), with_ = job([40]);
    with_.items.push({ id: 'fd', type: 'damper', x: 25, y: 10, cfm: 0, name: '' });
    const c = calc(with_);
    expect(c.dampers).toHaveLength(1);
    expect(c.dampers[0].ok).toBe(true);
    expect(row(with_, 'Fire damper, ')?.[1]).toBe('1');
    expect(pipe(plain) - pipe(with_)).toBeCloseTo(DAMPER_LEN, 3);
    /* a damper adds a little pressure, never takes any away */
    expect(c.worst).toBeGreaterThan(calc(plain).worst);
    expect(openEnds(with_)).toEqual([]);
    expect(problems(with_)).not.toMatch(/fire damper/);
  });
  it('on a bend it is flagged', () => {
    const p = job([20]);
    p.ducts.push({ id: 'up', x1: 25, y1: 10, x2: 25, y2: 25 });
    p.items.find((i) => i.id === 'o')!.y = 25;
    p.items.find((i) => i.id === 'o')!.x = 25;
    p.items.push({ id: 'fd', type: 'damper', x: 25, y: 10, cfm: 0, name: '' });
    expect(calc(p).dampers[0].ok).toBe(false);
    expect(problems(p)).toMatch(/fire damper is not on a straight piece/);
  });
});

describe('flex hose', () => {
  it('is listed by the foot with two clamps, is not sheet metal, and loses three times as much in a dust job', () => {
    const p = job([30, 6], 600, true);
    const rigid = calc(p).worst;
    p.ducts[1].flex = true;
    const c = calc(p), e = c.E.find((x) => x.duct === 'd1')!;
    expect(row(p, `${e.s.t} flex hose`)).toBeDefined();
    expect(row(p, `Hose clamp, ${e.s.t}`)?.[1]).toBe('2');
    /* the hose part costs 3× its friction */
    const extra = (2 * e.len * friction(e.q, e.s.de)) / 100;
    expect(c.worst - rigid).toBeCloseTo(extra, 6);
  });
  it('bends without an elbow', () => {
    const p = job([20], 600, true);
    p.ducts.push({ id: 'h', x1: 25, y1: 10, x2: 25, y2: 20, flex: true });
    Object.assign(p.items.find((i) => i.id === 'o')!, { x: 25, y: 20 });
    expect(Object.keys(calc(p).F).some((f) => /elbow/.test(f))).toBe(false);
  });
});

describe('sloping duct', () => {
  it('a run that drops at 45° gets a 45° elbow where it starts sloping, and its pipe is the sloping length', () => {
    const p = job([20, 10]);
    p.ducts[1].z = 13; p.ducts[1].z2 = 3;
    p.items.find((i) => i.id === 'o')!.z = 3;
    const c = calc(p);
    expect(Object.keys(c.F)).toContain('45° round elbow, ' + c.E[0].s.t);
    expect(c.tilts).toHaveLength(1);
    /* 2.5 ft inside the unit box; the rest is pipe less the elbow, along the slope */
    const rc = c.tilts[0].r, along = 20 - 2.5 + Math.hypot(10, 10);
    expect(pipe(p)).toBeCloseTo(along - 2 * rc, 2);
    expect(c.E[1].z).toBe(13);
    expect(c.E[1].z1).toBe(3);
    /* the 3D straight piece follows the slope */
    const d = solids(p, c).find((s) => s.kind === 'duct' && s.id === 'd1')!;
    const zs = d.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(8);
  });
});

describe('top port on the collector or unit', () => {
  it('goes straight up out of the top with one elbow turning along the run', () => {
    const p = job([30]);
    Object.assign(p.items[0], { top: true });
    const c = calc(p), r = c.risers.find((v) => v.top)!;
    expect(r).toBeDefined();
    expect(r.z1).toBe(4);
    expect(r.z0).toBe(13);
    expect(r.net).toBeCloseTo(13 - 4 - r.rc, 6);
    expect(c.E[0].t0).toBeCloseTo(r.rc, 6);
    expect(Object.entries(c.F).filter(([f]) => /elbow/.test(f)).reduce((a, [, f]) => a + f.qty, 0)).toBe(1);
    expect(problems(p)).not.toMatch(/passes through/);
  });
});

describe('exhaust fan with duct', () => {
  it('works out its grilles back to the fan, and they are not counted as makeup air', () => {
    const p = newProject('f', { shape: 'round', length: 60, width: 30 });
    p.items.push({ id: 'f', type: 'fan', x: 50, y: 10, cfm: 1000, name: '' });
    p.items.push({ id: 'g1', type: 'out', x: 20, y: 10, cfm: 500, name: '' }, { id: 'g2', type: 'out', x: 30, y: 10, cfm: 500, name: '' });
    p.ducts.push({ id: 'a', x1: 50, y1: 10, x2: 30, y2: 10 }, { id: 'b', x1: 30, y1: 10, x2: 20, y2: 10 });
    const c = calc(p);
    expect(c.N['50,10'].root).toBe(1);
    expect(c.E.find((e) => e.duct === 'a')!.q).toBe(1000);
    expect(c.N['20,10'].hit && c.N['20,10'].fan).toBe(1);
    const s = summarize(p, c);
    expect(s.delivered).toBe(0);
    expect(s.problems.map((w) => w.text).join()).not.toMatch(/grilles on the exhaust fan/);
    p.items[0].cfm = 1500;
    expect(problems(p)).toMatch(/grilles on the exhaust fan's duct add up to 1,000 CFM/);
  });
});

describe('wall louvers', () => {
  it("a collector's outlet duct ended at the wall blows out through a wall cap", () => {
    const p = job([20], 800, true);
    p.ducts.push({ id: 's', x1: 5, y1: 10, x2: 5, y2: 0, second: true });
    const c = calc(p);
    expect(c.louvers).toHaveLength(1);
    expect(c.louvers[0].flow).toBe('out');
    expect(materials(p, c).some((r) => /Wall louver or wall cap, .* \(air out to outside\)/.test(r[0]))).toBe(true);
  });
  it("a makeup unit's intake at a louver draws air in, and a duct ended at a louver is not capped", () => {
    const p = job([20]);
    p.ducts.push({ id: 's', x1: 5, y1: 10, x2: 0, y2: 10, second: true });
    expect(calc(p).louvers[0].flow).toBe('in');
    const q = job([20]);
    q.ducts.push({ id: 'x', x1: 15, y1: 10, x2: 15, y2: 0 });
    const made = addOpening(q, { x: 15, y: 0 }, 'louver');
    made.p.openings[0].flow = 'out';
    const c = calc(made.p);
    expect(c.louvers.some((l) => l.flow === 'out')).toBe(true);
    expect(Object.keys(c.F).some((f) => /end cap/.test(f))).toBe(false);
  });
});

describe('outlet turned', () => {
  it('blowing out the bottom adds an elbow at the end of the run, whose reach comes off the pipe', () => {
    const p = job([30]), straight = pipe(p);
    p.items.find((i) => i.id === 'o')!.face = 'down';
    const c = calc(p), elbows = Object.entries(c.F).filter(([f]) => /elbow/.test(f));
    expect(elbows).toHaveLength(1);
    expect(straight - pipe(p)).toBeCloseTo(c.risers.find((r) => r.boot)!.rc, 3);
    expect(openEnds(p)).toEqual([]);
  });
  it('out the side turns level', () => {
    const p = job([30]);
    p.items.find((i) => i.id === 'o')!.face = 'left';
    const c = calc(p);
    expect(c.bends).toHaveLength(1);
    expect(c.bends[0].outDir.y).toBe(-1);
  });
});

describe('dust bin apart from the collector', () => {
  it('stands where it was put', () => {
    const p = job([20], 800, true);
    Object.assign(p.items[0], { binD: 23.5, binH: 35, binX: 20, binY: 25 });
    expect(dustBin(p.items[0], 3, p)).toMatchObject({ x: 20, y: 25, apart: true, clear: true });
    Object.assign(p.items[0], { binX: 5, binY: 10 });
    expect(dustBin(p.items[0], 3, p)!.clear).toBe(true);
  });
});

describe('floor hole and duct under the floor', () => {
  it('a hole goes on the list; a duct under the floor with no hole is warned about', () => {
    const p = job([20]);
    p.ducts[0].z = -1; p.items.find((i) => i.id === 'o')!.z = -1;
    expect(problems(p)).toMatch(/under the floor, but there is no hole/);
    const q = addOpening(p, { x: 24, y: 12 }, 'floor').p;
    expect(q.openings[0]).toMatchObject({ x: 24, y: 12, kind: 'floor' });
    expect(materials(q, calc(q)).some((r) => /^Hole in the floor, 24" × 24"/.test(r[0]))).toBe(true);
    expect(problems(q)).not.toMatch(/no hole/);
  });
});

describe('fittings never pass through a unit', () => {
  it('a run drawn through another unit box is warned about', () => {
    const p = job([40]);
    p.items.push({ id: 'u2', type: 'unit', x: 30, y: 10, cfm: 0, name: 'Other', w: 4, d: 4 });
    /* a second unit in the middle of the run: the run now starts there too, so move it off the line a little */
    p.items[2].y = 11;
    expect(problems(p)).toMatch(/passes through the unit or fan box/);
  });
});

describe('inches', () => {
  it('shows and reads lengths in inches', () => {
    setInches(true);
    expect(feet(12.5)).toBe('150"');
    expect(feet(42 + 11 / 16 / 12)).toBe('504 11/16"');
    expect(parseFeet('150')).toBeCloseTo(12.5, 9);
    expect(parseFeet('150 1/2')).toBeCloseTo(150.5 / 12, 9);
    expect(parseFeet("12'")).toBe(12);
    setInches(false);
    expect(feet(12.5)).toBe("12' 6\"");
    expect(parseFeet('150')).toBe(150);
  });
});

describe('the file keeps everything new', () => {
  it('round trips', () => {
    const p = job([20, 10], 800, true);
    Object.assign(p.ducts[1], { z: 13, z2: 9, flex: true });
    Object.assign(p.items[0], { top: true, binD: 20, binH: 24, binX: 30, binY: 20 });
    p.items[1].face = 'down';
    p.items.push({ id: 'fd', type: 'damper', x: 15, y: 10, cfm: 0, name: '' });
    p.openings.push({ id: 'h', name: '', x: 10, y: 10, width: 2, height: 1, vertical: false, kind: 'floor' }, { id: 'l', name: '', x: 0, y: 10, width: 2, vertical: true, kind: 'louver', flow: 'in' });
    p.extraFittings.push({ id: 'x', type: 'relb', name: 'Spare', qty: 1, par: { D: 6, a: 90 }, at: { x: 12, y: 20, z: 8, turn: 90 } });
    p.settings.units = 'ft';
    expect(readProject(writeProject(p))).toEqual(p);
  });
});

describe('material list PDF', () => {
  it('wraps a long line under itself and numbers the pages', () => {
    const long = 'Round elbow, 6", drawband. Note: ' + 'keep this one for the far end by the planer '.repeat(4);
    const pages = materialSheets([[long, '1', '2 lb'], ['6" duct', '10 ft', '9 lb']], 'Shop: material list');
    const texts = pages[0].filter((o): o is { t: string } & typeof o => 't' in o).map((o) => o.t);
    expect(texts[0]).toBe('Shop: material list');
    expect(texts.filter((t) => t.includes('planer')).length).toBeGreaterThan(1);
    expect(texts.filter((t) => t.includes('planer') && t.length > 96)).toEqual([]);
    expect(texts).toContain('Page 1 of 1');
  });
});
