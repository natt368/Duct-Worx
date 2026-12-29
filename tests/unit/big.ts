import { newProject } from '../../src/core/schema';
import type { Project } from '../../src/core/types';

/** A very large job: a unit feeding 10 long mains, 300 duct sections and 200 outlets in all. */
export function bigJob(): Project {
  const p = newProject('Big job', { length: 440, width: 420, shape: 'round' });
  const duct = (x1: number, y1: number, x2: number, y2: number) => p.ducts.push({ id: 'd' + p.ducts.length, x1, y1, x2, y2 });
  p.items = [{ id: 'u', type: 'unit', x: 10, y: 20, cfm: 200 * 200, name: '' }];
  duct(10, 20, 10, 20 + 9 * 40);
  for (let m = 0; m < 10; m++) {
    const y = 20 + m * 40;
    duct(10, y, 10 + 10 * 40, y);
    for (let i = 1; i <= 10; i++)
      for (const side of [-12, 12]) {
        const x = 10 + i * 40;
        duct(x, y, x, y + side);
        p.items.push({ id: `o${m}-${i}-${side}`, type: 'out', x, y: y + side, cfm: 200, name: '' });
      }
  }
  return p;
}
