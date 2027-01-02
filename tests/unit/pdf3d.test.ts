import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { viewSheet } from '../../src/core/draw';
import { materials } from '../../src/core/report';
import { newProject } from '../../src/core/schema';
import { DUST } from '../../src/core/types';

describe('job PDF 3D page', () => {
  it('shows the dust bin, an inserted fitting and the damper by name, and names the collector connection', () => {
    const p = newProject('v', { ...DUST, length: 60, width: 30 });
    p.items.push({ id: 'u', type: 'unit', x: 5, y: 10, cfm: 800, name: '', binD: 23.5, binH: 35, top: true });
    p.items.push({ id: 'o', type: 'out', x: 35, y: 10, cfm: 800, name: '', open: '6' });
    p.items.push({ id: 'fd', type: 'damper', x: 20, y: 10, cfm: 0, name: '' });
    p.ducts.push({ id: 'a', x1: 5, y1: 10, x2: 35, y2: 10 });
    p.extraFittings.push({ id: 'x', type: 'relb', name: '', qty: 1, par: { D: 6, a: 90 }, at: { x: 30, y: 20 } });
    const c = calc(p), texts = viewSheet(p, c, 'd').flatMap((o) => ('t' in o ? [o.t] : []));
    expect(texts).toContain('Dust bin');
    expect(texts).toContain('Fire damper');
    expect(texts.some((t) => /elbow/i.test(t))).toBe(true);
    expect(texts.some((t) => /0 CFM/.test(t) && /damper/i.test(t))).toBe(false);
    expect(materials(p, c).some((r) => r[0].startsWith('Collector connection'))).toBe(true);
  });
});
