import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { exampleShop } from '../../src/core/sample';
import { solids } from '../../src/core/solid';

describe('3D parts', () => {
  for (const shape of ['round', 'rect'] as const)
    it(`builds sound geometry for the example shop, ${shape}`, () => {
      const p = exampleShop();
      p.settings.shape = shape;
      p.ducts[1].z = 10;
      const parts = solids(p, calc(p));
      expect(parts.filter((q) => q.kind === 'duct').length).toBeGreaterThan(5);
      expect(parts.filter((q) => q.kind === 'fitting').length).toBeGreaterThan(10);
      for (const q of parts) {
        expect(q.positions.every((v) => Number.isFinite(v))).toBe(true);
        expect(Math.max(...q.index)).toBeLessThan(q.positions.length / 3);
        for (let i = 0; i < q.positions.length; i += 3) {
          expect(q.positions[i]).toBeGreaterThan(-1);
          expect(q.positions[i]).toBeLessThan(81);
          expect(q.positions[i + 2]).toBeGreaterThan(5);
          expect(q.positions[i + 2]).toBeLessThan(16);
        }
      }
    });
  it('puts an elbow’s ends on the runs it joins', () => {
    const p = exampleShop(), c = calc(p), b = c.bends[0];
    const part = solids(p, c).find((q) => q.id === b.f)!;
    const centre = (from: number) => [0, 1, 2].map((k) => { let s = 0; for (let i = 0; i < 32; i++) s += part.positions[(from + i) * 3 + k]; return +(s / 32).toFixed(3); });
    expect(centre(0)).toEqual([+(b.n.x - b.inDir.x * b.r).toFixed(3), +(b.n.y - b.inDir.y * b.r).toFixed(3), b.z]);
    expect(centre(8 * 32)).toEqual([+(b.n.x + b.outDir.x * b.r).toFixed(3), +(b.n.y + b.outDir.y * b.r).toFixed(3), b.z]);
  });
});
