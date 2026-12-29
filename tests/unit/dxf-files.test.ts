import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { dxf } from '../../src/core/dxf';
import { TY, make } from '../../src/core/fittings';

/* With DXF_OUT set, writes one file per fitting type so scripts/check_dxf.py can open them in ezdxf. */
it('makes a DXF for every fitting type', () => {
  const out = process.env.DXF_OUT;
  if (out) mkdirSync(out, { recursive: true });
  for (const type of Object.keys(TY))
    for (const [tag, allow] of [['plain', { seam: 0, end: 0 }], ['allow', { seam: 0.5, end: 1 }]] as const) {
      const text = dxf(make(type, {}, allow));
      expect(text).toContain('CUT');
      if (out) writeFileSync(`${out}/${type}-${tag}.dxf`, text);
    }
});
