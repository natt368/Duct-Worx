import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { connect } from '../../src/core/edit';
import { newProject } from '../../src/core/schema';
import type { Project } from '../../src/core/types';

/* a unit feeding a main along y = 10, and one loose duct that should end up fed */
const job = (loose: [number, number, number, number]): Project => {
  const p = newProject('t', { length: 80, width: 50, shape: 'round', friction: 0.08 });
  const [x1, y1, x2, y2] = loose;
  p.ducts = [{ id: 'main', x1: 5, y1: 10, x2: 30, y2: 10 }, { id: 'loose', x1, y1, x2, y2 }];
  p.items = [{ id: 'u', type: 'unit', x: 5, y: 10, cfm: 1000, name: '' }, { id: 'o', type: 'out', x: x2, y: y2, cfm: 1000, name: '' }];
  return p;
};

describe('connecting two ducts', () => {
  const cases: [string, [number, number, number, number]][] = [
    ['a gap in a straight line', [36, 10, 50, 10]],
    ['around a corner', [40, 16, 40, 30]],
    ['off to one side', [34, 14, 50, 14]],
    ['below the middle of the main', [15, 18, 15, 30]],
    ['side by side', [10, 14, 25, 14]],
    ['back past the end of the main', [20, 16, 40, 16]],
    ['crossing without a joint', [15, 4, 15, 30]],
  ];
  for (const [name, loose] of cases)
    for (const order of [['main', 'loose'], ['loose', 'main']])
      it(`${name}, ${order[0]} first`, () => {
        const p = job(loose);
        const r = connect(p, order[0], order[1]);
        if (!('p' in r)) throw new Error(r.why);
        const c = calc(r.p);
        expect(c.N[r.p.items[1].x + ',' + r.p.items[1].y].hit).toBeTruthy();
        expect(c.loop).toBe(false);
        expect(connect(r.p, 'main', 'loose')).toHaveProperty('why');
      });
});
