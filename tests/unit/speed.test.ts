import { describe, expect, it } from 'vitest';
import { calc } from '../../src/core/calc';
import { materials, summarize } from '../../src/core/report';
import { bigJob } from './big';

describe('a very large job', () => {
  it('has 300 duct sections and 200 outlets, and works out in well under a second', () => {
    const p = bigJob();
    const t = performance.now();
    const c = calc(p), s = summarize(p, c);
    materials(p, c);
    const ms = performance.now() - t;
    expect(c.E.length).toBeGreaterThanOrEqual(300);
    expect(s.delivered).toBe(40000);
    /* generous, so a slow build machine does not fail it; it takes a small fraction of this on a normal computer */
    expect(ms).toBeLessThan(1000);
    console.log(`big job: ${c.E.length} sections, ${ms.toFixed(0)} ms`);
  });
});
