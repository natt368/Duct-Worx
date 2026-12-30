import { describe, expect, it } from 'vitest';
import { calc, faceOf } from '../../src/core/calc';
import { exampleShop } from '../../src/core/sample';
import { openEnds } from './joints';

describe('outlet size', () => {
  it('reads the typed size in feet, left to right first', () => {
    expect(faceOf({ open: '24x12' })).toEqual({ w: 2, d: 1, round: false });
    expect(faceOf({ open: '18' })).toEqual({ w: 1.5, d: 1.5, round: true });
    expect(faceOf({ open: 'big' })).toBeNull();
  });
  it('adds one transition and keeps the elbow off the level run on a drop', () => {
    const p = exampleShop(), before = calc(p);
    p.items[1].open = '24x12';
    const after = calc(p), total = (c: typeof after) => Object.values(c.F).reduce((n, f) => n + f.qty, 0);
    expect(total(after)).toBe(total(before) + 1);
    /* the drop's elbow still comes off the level duct, exactly as it did before */
    expect(after.E.map((e) => e.net)).toEqual(before.E.map((e) => e.net));
  });
  it('leaves no gap in 3D', () => {
    const p = exampleShop();
    p.items.forEach((i) => { if (i.type === 'out') i.open = '24x12'; });
    expect(openEnds(p)).toEqual([]);
  });
});
