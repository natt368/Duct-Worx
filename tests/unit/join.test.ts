import { expect, it } from 'vitest';
import { exampleShop } from '../../src/core/sample';
import { calc } from '../../src/core/calc';
import { jobFittings, materials } from '../../src/core/report';
import { readProject, writeProject } from '../../src/core/schema';

it('records how each fitting joins the duct, without changing any pattern, and keeps it in the file', () => {
  const p = exampleShop(), before = jobFittings(p);
  p.settings.join = 'Collar';
  p.joins = { [before[0].label]: 'Flange' };
  const after = jobFittings(p);
  expect(after[0].join).toBe('Flange');
  expect(after[1].join).toBe('Collar');
  expect(after.map((f) => f.b!.P)).toEqual(before.map((f) => f.b!.P));
  expect(after[0].b!.K).toContainEqual(['Connection', 'Flange']);
  expect(materials(p, calc(p)).map((r) => r[0])).toContain(`${before[0].label}, flange`);
  const back = readProject(writeProject(p));
  expect([back.settings.join, back.joins]).toEqual(['Collar', p.joins]);
});
