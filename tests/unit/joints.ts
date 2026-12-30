import { calc } from '../../src/core/calc';
import { solids, type Part, type V3 } from '../../src/core/solid';
import type { Project } from '../../src/core/types';

const N = 32;
const ringAt = (p: Part, i: number): V3 => {
  const s: V3 = [0, 0, 0];
  for (let j = 0; j < N; j++) for (let k = 0; k < 3; k++) s[k] += p.positions[(i * N + j) * 3 + k] / N;
  return s;
};
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const toSegment = (q: V3, a: V3, b: V3) => {
  const d = b.map((v, k) => v - a[k]), l = d.reduce((s, v) => s + v * v, 0);
  const t = l ? Math.max(0, Math.min(1, d.reduce((s, v, k) => s + v * (q[k] - a[k]), 0) / l)) : 0;
  return dist(q, a.map((v, k) => v + d[k] * t) as V3);
};

/** Open ends in the 3D job: ends of parts that touch no other part, outlet or unit. */
export function openEnds(p: Project): string[] {
  const c = calc(p), parts = solids(p, c), out: string[] = [];
  const axes = parts.map((q) => Array.from({ length: q.positions.length / 3 / N }, (_, i) => ringAt(q, i)));
  axes.forEach((axis, n) => {
    for (const end of [axis[0], axis[axis.length - 1]]) {
      /* a branch starts on the skin of the main; everything else has to meet centre to centre */
      const skin = /branch|collar/.test(parts[n].id);
      const joined = axes.some((other, m) => m !== n && other.slice(1).some((b, i) => {
        const radius = skin ? dist(other[i], parts[m].positions.slice(i * N * 3, i * N * 3 + 3) as V3) : 0;
        return toSegment(end, other[i], b) < radius + 0.05;
      }));
      const atItem = p.items.some((i) => i.type !== 'fan' && Math.hypot(i.x - end[0], i.y - end[1]) <= (i.type === 'unit' ? 2.55 : 0.05));
      const closed = dist(end, parts[n].positions.slice((end === axis[0] ? 0 : axis.length - 1) * N * 3).slice(0, 3) as V3) < 0.01;
      if (!joined && !atItem && !closed) out.push(`${parts[n].kind} ${parts[n].id.length > 30 ? 'duct' : parts[n].id} at ${end.map((v) => v.toFixed(2)).join(', ')}`);
    }
  });
  return out;
}
