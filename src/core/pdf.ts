import type { Op, Style } from './draw';

const HW = [...'fijlt.,\'|!I:;/ ()'];
const textWidth = (t: string, z: number) => [...t].reduce((a, c) => a + (HW.includes(c) ? 0.28 : /[A-Zmw×]/.test(c) ? 0.7 : 0.556), 0) * z;
const G: Record<Style, [number, number, 1?]> = { cut: [0, 1.1], net: [0.45, 0.4], bend: [0.25, 0.5, 1], dim: [0.5, 0.4], face: [0.35, 0.3], room: [0.5, 0.5], solid: [0.3, 0.2] };

export function pdf(pages: Op[][]): Uint8Array {
  const n = (v: number) => v.toFixed(2), Y = (y: number) => n(612 - y);
  const lat = (t: string) => [...t.replace(/[−–]/g, '-')].map((c) => (c.charCodeAt(0) < 256 && c.length === 1 ? c : '?')).join('').replace(/[\\()]/g, '\\$&');
  const body = pages.map((o) => o.map((q) => {
    if ('p' in q) {
      const [g, w, d] = G[q.s];
      return `${g} G ${w} w ${d ? '[4 3]' : '[]'} 0 d ${q.f != null ? n(q.f) + ' g ' : ''}${q.p.map((p, i) => n(p[0]) + ' ' + Y(p[1]) + (i ? ' l' : ' m')).join(' ')} ${q.f != null ? 'b' : q.z ? 's' : 'S'}`;
    }
    const wd = textWidth(q.t, q.sz), sh = q.a === 'middle' ? wd / 2 : q.a === 'end' ? wd : 0;
    return `0 g BT /F1 ${q.sz} Tf ${q.r ? `0 1 -1 0 ${n(q.x)} ${n(612 - q.y - sh)}` : `1 0 0 1 ${n(q.x - sh)} ${Y(q.y)}`} Tm (${lat(q.t)}) Tj ET`;
  }).join('\n'));
  const ob = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => 4 + i * 2 + ' 0 R').join(' ')}]>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'];
  body.forEach((s, i) => ob.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 792 612]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${s.length}>>\nstream\n${s}\nendstream`));
  let d = '%PDF-1.4\n';
  const off = ob.map((s, i) => { const at = d.length; d += `${i + 1} 0 obj\n${s}\nendobj\n`; return at; }), x = d.length;
  d += `xref\n0 ${ob.length + 1}\n0000000000 65535 f \n${off.map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${ob.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return Uint8Array.from(d, (c) => c.charCodeAt(0));
}
