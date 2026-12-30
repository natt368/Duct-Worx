import { describe, expect, it } from 'vitest';
import { calc, type XY } from '../../src/core/calc';
import { exampleShop } from '../../src/core/sample';
import type { Project } from '../../src/core/types';

const inside = (q: XY, poly: XY[]) => {
  let n = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) n = !n;
  }
  return n;
};

/** Spots along the drawn ducts that the 2D plan leaves empty. */
function holes(p: Project): string[] {
  const c = calc(p), polys = [...c.E.map((e) => e.poly), ...c.shapes.map((s) => s.p)], out: string[] = [];
  for (const e of c.E)
    for (let i = 1; i < 200; i++) {
      /* a hair off the centre line, so a point never sits exactly on an edge */
      const q = { x: e.a.x + ((e.b.x - e.a.x) * i) / 200 + 0.0011, y: e.a.y + ((e.b.y - e.a.y) * i) / 200 + 0.0013 };
      const corner = c.bends.some((b) => Math.hypot(b.n.x - q.x, b.n.y - q.y) <= b.r);
      const unit = p.items.some((u) => u.type === 'unit' && Math.hypot(u.x - q.x, u.y - q.y) <= 2.55);
      if (!corner && !unit && !polys.some((s) => inside(q, s))) out.push(`${q.x.toFixed(1)}, ${q.y.toFixed(1)}`);
    }
  return out;
}

const vary: [string, (p: Project) => void][] = [
  ['as drawn', () => {}],
  ['a 2 ft drop on a big branch', (p) => { p.items[1].cfm = 6000; }],
  ['a lower run at the end of the main', (p) => { p.ducts[1].z = 9; }],
  ['a low branch', (p) => { p.ducts[2].z = 9; }],
  ['a low unit', (p) => { p.items[0].z = 8; }],
];

describe('the 2D plan shows duct all the way', () => {
  for (const shape of ['round', 'rect'] as const)
    for (const [name, change] of vary)
      it(`${shape}: ${name}`, () => {
        const p = exampleShop();
        p.settings.shape = shape;
        change(p);
        expect(holes(p)).toEqual([]);
      });
});
