import { afterEach, describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { setInches, typedToFeet } from '../../src/core/format';
import { materials, summarize } from '../../src/core/report';
import { newProject } from '../../src/core/schema';
import { friction, LOSS, velocityPressure } from '../../src/core/sizing';
import { DAMPER_LEN, DUST, type Project } from '../../src/core/types';

afterEach(() => setInches(false));

const rows = (p: Project) => materials(p, calc(p));
const row = (p: Project, start: string) => rows(p).find((r) => r[0].startsWith(start));
const problems = (p: Project) => summarize(p, calc(p)).problems.map((w) => w.text).join('\n');

/** A collector with one saw, and an exhaust fan pulling from two 450 CFM grilles through a tee. */
const dustWithFan = () => {
  const p = newProject('t', { ...DUST, length: 60, width: 30 });
  p.items.push({ id: 'u', type: 'unit', x: 5, y: 5, cfm: 1200, name: '' });
  p.ducts.push({ id: 'm', x1: 5, y1: 5, x2: 30, y2: 5 });
  p.items.push({ id: 'o', type: 'out', x: 30, y: 5, cfm: 400, name: 'Table saw', open: '4' });
  p.items.push({ id: 'f', type: 'fan', x: 5, y: 20, cfm: 900, name: '' });
  p.ducts.push({ id: 'a', x1: 5, y1: 20, x2: 20, y2: 20 }, { id: 'b', x1: 20, y1: 20, x2: 40, y2: 20 }, { id: 'c', x1: 20, y1: 20, x2: 20, y2: 28 });
  p.items.push({ id: 'g1', type: 'out', x: 40, y: 20, cfm: 450, name: '' }, { id: 'g2', type: 'out', x: 20, y: 28, cfm: 450, name: '' });
  return p;
};

describe('exhaust fan duct in a dust job', () => {
  it('carries all its grilles at once, not just the machines running at once', () => {
    const c = calc(dustWithFan()), a = c.E.find((e) => e.duct === 'a')!;
    /* both grilles pull at once: 900 CFM, not the one biggest grille (450) */
    expect(a.q).toBe(900);
    /* sized as exhaust duct, not squeezed down to chip speed (a 4" at 10,000 ft/min) */
    expect(a.v).toBeLessThan(DUST.maxVelocity!);
  });
  it('gets no blast gates, lists its grilles as grilles, and is not called too slow for chips', () => {
    const p = dustWithFan();
    expect(row(p, 'Blast gate, ')?.[1]).toBe('1');
    expect(row(p, 'Machine')?.[1]).toBe('1');
    expect(row(p, 'Exhaust grille')?.[1]).toBe('2');
    expect(problems(p)).not.toMatch(/too slow to carry chips|chips can settle/);
  });
  it('does not add the fan run to the collector\'s pressure', () => {
    const p = dustWithFan(), alone = dustWithFan();
    alone.items = alone.items.filter((i) => !['f', 'g1', 'g2'].includes(i.id));
    alone.ducts = alone.ducts.filter((d) => d.id === 'm');
    expect(calc(p).worst).toBeCloseTo(calc(alone).worst, 9);
  });
});

it('a makeup air job: the unit\'s worst pressure leaves out an exhaust fan\'s long grille run', () => {
  const p = newProject('t', { shape: 'round', length: 200, width: 30 });
  p.items.push({ id: 'u', type: 'unit', x: 5, y: 5, cfm: 800, name: '' }, { id: 'o', type: 'out', x: 25, y: 5, cfm: 800, name: '' });
  p.ducts.push({ id: 'm', x1: 5, y1: 5, x2: 25, y2: 5 });
  const before = calc(p).worst;
  p.items.push({ id: 'f', type: 'fan', x: 5, y: 20, cfm: 800, name: '' }, { id: 'g', type: 'out', x: 190, y: 20, cfm: 800, name: '' });
  p.ducts.push({ id: 'x', x1: 5, y1: 20, x2: 190, y2: 20 });
  expect(calc(p).worst).toBeCloseTo(before, 9);
  expect(summarize(p, calc(p)).delivered).toBe(800);
});

it('the elbow where a run starts to slope adds an elbow\'s loss', () => {
  const level = newProject('t', { shape: 'round', length: 60, width: 30 });
  level.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 800, name: '' }, { id: 'o', type: 'out', x: 35, y: 10, cfm: 800, name: '', z: 3 });
  level.ducts.push({ id: 'a', x1: 5, y1: 10, x2: 25, y2: 10 }, { id: 'b', x1: 25, y1: 10, x2: 35, y2: 10, z: 13, z2: 3 });
  const c = calc(level), b = c.E.find((e) => e.duct === 'b')!;
  expect(c.tilts).toHaveLength(1);
  expect(b.kt).toBe(LOSS.elbow);
  /* the far end: along the level run, down the 45° slope (√200 ft), and one elbow */
  const a = c.E.find((e) => e.duct === 'a')!;
  const hand = (a.len * friction(800, a.s.de)) / 100 + (Math.hypot(10, 10) * friction(800, b.s.de)) / 100 + LOSS.elbow * velocityPressure(b.v);
  expect(c.N['35,10'].dp).toBeCloseTo(hand, 9);
});

it('a dust main ended at a louver pulls air in there', () => {
  const p = newProject('t', { ...DUST, length: 60, width: 30 });
  p.items.push({ id: 'u', type: 'unit', x: 20, y: 10, cfm: 1200, name: '' }, { id: 'o', type: 'out', x: 20, y: 25, cfm: 400, name: '', open: '4' });
  p.ducts.push({ id: 'm', x1: 20, y1: 10, x2: 20, y2: 25 }, { id: 'w', x1: 20, y1: 10, x2: 60, y2: 10 });
  p.openings.push({ id: 'l', name: '', x: 60, y: 10, width: 2, vertical: true, kind: 'louver' });
  const lv = calc(p).louvers.find((l) => l.n.x === 60)!;
  expect(lv.flow).toBe('in');
});

it('a fire damper on a fan\'s discharge duct is listed and its sleeve comes off that duct', () => {
  const p = newProject('t', { shape: 'round', length: 60, width: 30 });
  p.items.push({ id: 'f', type: 'fan', x: 20, y: 10, cfm: 800, name: '' }, { id: 'g', type: 'out', x: 5, y: 10, cfm: 800, name: '' });
  p.ducts.push({ id: 'in', x1: 20, y1: 10, x2: 5, y2: 10 }, { id: 'out', x1: 20, y1: 10, x2: 60, y2: 10, second: true });
  const without = calc(p).E.find((e) => e.duct === 'out')!.net;
  p.items.push({ id: 'fd', type: 'damper', x: 40, y: 10, cfm: 0, name: '' });
  const c = calc(p);
  expect(c.dampers).toHaveLength(1);
  expect(c.dampers[0].ok).toBe(true);
  expect(row(p, 'Fire damper, ')?.[1]).toBe('1');
  expect(without - c.E.filter((e) => e.duct === 'out').reduce((s, e) => s + e.net, 0)).toBeCloseTo(DAMPER_LEN, 6);
  expect(problems(p)).not.toMatch(/fire damper/);
});

it('a duct out of the top of a unit may turn right over the box', () => {
  const p = newProject('t', { shape: 'round', length: 60, width: 30 });
  p.items.push({ id: 'u', type: 'unit', x: 10, y: 10, cfm: 800, name: '', top: true }, { id: 'o', type: 'out', x: 12, y: 25, cfm: 800, name: '' });
  p.ducts.push({ id: 'a', x1: 10, y1: 10, x2: 12, y2: 10 }, { id: 'b', x1: 12, y1: 10, x2: 12, y2: 25 });
  expect(problems(p)).not.toMatch(/sits inside the unit box/);
});

describe('a feet box shown in inches', () => {
  it('reads what is typed the way the drawing boxes do, and never lands 12 times off', () => {
    setInches(true);
    expect(+typedToFeet('150')).toBeCloseTo(12.5, 9);
    expect(+typedToFeet('150 1/2')).toBeCloseTo(150.5 / 12, 9);
    expect(+typedToFeet("12'")).toBe(12);
    expect(+typedToFeet("12' 6")).toBe(12.5);
    expect(+typedToFeet('6"')).toBe(0.5);
    expect(+typedToFeet('-24')).toBe(-2);
    expect(typedToFeet('')).toBe('');
    expect(typedToFeet('abc')).toBe('abc');
    /* typed inches come back as the same inches, with no rounding left over */
    expect(Math.round(+typedToFeet('150.5') * 12 * 10000) / 10000).toBe(150.5);
    expect(Math.round(+typedToFeet('124') * 12 * 10000) / 10000).toBe(124);
  });
});
