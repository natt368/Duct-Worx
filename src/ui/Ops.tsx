import type { Op, Style } from '../core/draw';

const ST: Record<Style, [string, number, string?]> = {
  cut: ['var(--ink)', 1.8], net: ['var(--mut)', 0.7], bend: ['var(--duct)', 1, '6 4'], dim: ['var(--mut)', 0.8], face: ['var(--edge)', 0.5], room: ['var(--mut)', 1], solid: ['var(--edge)', 0.3],
};

export function Ops({ ops }: { ops: Op[] }) {
  return (
    <>
      {ops.map((o, i) =>
        'p' in o ? (
          <path
            key={i}
            d={'M' + o.p.map((q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') + (o.z ? 'Z' : '')}
            fill={o.f != null ? `rgb(${[0, 6, 14].map((c) => Math.round(o.f! * 225 + c)).join()})` : 'none'}
            stroke={ST[o.s][0]} strokeWidth={ST[o.s][1]} strokeDasharray={ST[o.s][2]} strokeLinejoin="round"
          />
        ) : (
          <text key={i} x={o.x} y={o.y} fontSize={o.sz} strokeWidth={3} textAnchor={o.a ?? 'start'} transform={o.r ? `rotate(-90 ${o.x} ${o.y})` : undefined}>{o.t}</text>
        ),
      )}
    </>
  );
}
