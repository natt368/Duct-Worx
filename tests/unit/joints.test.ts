import { describe, expect, it } from 'vitest';
import { exampleShop } from '../../src/core/sample';
import type { Project } from '../../src/core/types';
import { openEnds } from './joints';

const vary: [string, (p: Project) => void][] = [
  ['as drawn', () => {}],
  ['a branch nearly as big as the main', (p) => { p.items[1].cfm = 6000; }],
  ['a low branch', (p) => { p.ducts[2].z = 9; }],
  ['a lower run at the end of the main', (p) => { p.ducts[1].z = 9; }],
  ['drops too short for their elbows', (p) => { p.items.forEach((i) => { if (i.type === 'out') i.z = 12.8; }); }],
  ['a low unit', (p) => { p.items[0].z = 8; }],
  ['no drops', (p) => { p.items.forEach((i) => delete i.z); }],
  ['a drop off the main as it carries on', (p) => { p.items.push({ id: 'mid', type: 'out', x: 30, y: 16, cfm: 300, name: '', z: 9 }); }],
  ['dead ends with caps', (p) => { p.items = p.items.filter((i) => i.y !== 25); }],
];

describe('the 3D job is one connected piece of duct', () => {
  for (const shape of ['round', 'rect'] as const)
    for (const [name, change] of vary)
      it(`${shape}: ${name}`, () => {
        const p = exampleShop();
        p.settings.shape = shape;
        change(p);
        expect(openEnds(p)).toEqual([]);
      });
});
