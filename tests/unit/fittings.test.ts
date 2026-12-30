import { describe, expect, it } from 'vitest';
import { dxf } from '../../src/core/dxf';
import { TY, basePar, dist3, make, std, type Fitting, type Pt3 } from '../../src/core/fittings';
import { heatBtuh, sizeFor } from '../../src/core/sizing';
import { prototype } from './prototype';

const none = { seam: 0, end: 0 };
const surface = (r: Fitting) => {
  const tri = (a: Pt3, b: Pt3, c: Pt3) => { const x = dist3(a, b), y = dist3(b, c), z = dist3(c, a), p = (x + y + z) / 2; return Math.sqrt(Math.max(0, p * (p - x) * (p - y) * (p - z))); };
  return r.F.reduce((q, f) => q + f.slice(2).reduce((u, _, i) => u + tri(f[0], f[i + 1], f[i + 2]), 0), 0);
};
const blanks = (r: Fitting) => r.P.map((p) => `${p.w.toFixed(2)} x ${p.h.toFixed(2)}`);

describe('fitting patterns from the brief', () => {
  const cases: [string, string, Record<string, number>, string[], number | null][] = [
    ['Square to round', 's2r', { W: 20, H: 14, D: 14, L: 12, n: 6, pc: 2 }, ['32.49 x 14.20'], 692.3],
    ['Round elbow', 'relb', { D: 14, a: 90, R: 21, g: 5 }, ['43.98 x 5.57', '43.98 x 11.14'], 1469.8],
    ['Square elbow', 'belb', { W: 20, H: 14, a: 90, T: 10 }, ['30.00 x 30.00', '47.12 x 14.00', '15.71 x 14.00'], 2135.7],
    ['Round reducer', 'cone', { A: 18, B: 14, L: 12, ox: 0 }, ['54.07 x 17.72'], 611.5],
    ['Square transition', 'rr', { W: 20, H: 14, W2: 14, H2: 12, L: 12 }, ['20.00 x 12.04', '14.00 x 12.37'], 731.0],
    ['Round branch', 'tap', { D: 18, d: 12, a: 90, L: 6 }, ['37.70 x 8.29', '12.00 x 13.14'], null],
    ['Square branch', 'shoe', { W: 12, H: 12, L: 12, S: 4 }, ['16.00 x 12.00', '12.00 x 13.66', '12.00 x 12.00'], 611.9],
  ];
  it.each(cases)('%s', (_n, type, par, size, area) => {
    const r = make(type, par, none);
    expect(blanks(r)).toEqual(size);
    if (area !== null) expect(r.area.toFixed(1)).toBe(area.toFixed(1));
  });

  it('flat area matches the 3D surface within 0.5%, including random offsets', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let tried = 0;
    for (let i = 0; i < 300; i++) {
      for (const type of Object.keys(TY).filter((t) => t !== 'tap' && t !== 'wye')) {
        const par = basePar(type);
        for (const k of Object.keys(par)) if (['W', 'H', 'D', 'A', 'B', 'W2', 'H2'].includes(k)) par[k] = 8 + Math.round(rnd() * 30);
        for (const k of ['ox', 'oy']) if (k in par && i % 2) par[k] = Math.round(rnd() * 10 - 5);
        const r = make(type, std(type, par), none);
        expect(Math.abs(r.area - surface(r)) / surface(r), `${type} ${JSON.stringify(par)}`).toBeLessThan(0.005);
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(2000);
  });

  it('matches the prototype exactly, with allowances, including the DXF', () => {
    const old = prototype();
    /* the types added after the prototype have nothing to compare with */
    const added = ['rcap', 'bcap', 'roff', 'boff', 'tapx', 'wye'];
    for (const type of Object.keys(TY).filter((t) => !added.includes(t)))
      for (const set of [none, { seam: 0.5, end: 1 }]) {
        const a = make(type, {}, set), b = old.make(type, {}, set);
        expect(dxf(a)).toBe(old.dxf(b));
        expect(a.K).toEqual(b.K);
        expect(a.area).toBeCloseTo(b.area, 9);
      }
  });

  it('keeps the finished size when allowances are added', () => {
    const a = make('rr', {}, none), b = make('rr', {}, { seam: 0.5, end: 1 });
    expect(b.P.map((p) => p.pts)).toEqual(a.P.map((p) => p.pts));
    expect(b.area).toBeGreaterThan(a.area);
  });
});

describe('sizing from the brief', () => {
  it('4,000 CFM gives 26 inch round', () => {
    expect(sizeFor(4000, { shape: 'round', friction: 0.08, maxVelocity: 1200, maxDuctHeight: 14 }).t).toBe('26"');
  });
  it('heats 4,000 CFM from -35 to 18 with about 412,000 BTU/h', () => {
    expect(Math.round(heatBtuh(4000, -35, 18) / 1000)).toBe(412);
  });
});
