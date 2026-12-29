import type { Fitting, Pt2 } from './fittings';

export interface Shape2D { cut: Pt2[]; bends: Pt2[][] }
/** DXF R12 in inches. Cut lines on CUT, bend lines on BEND. */
export function dxfShapes(shapes: Shape2D[]): string {
  const o = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '1', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '2', '0', 'LAYER', '2', 'CUT', '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'LAYER', '2', 'BEND', '70', '0', '62', '1', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  const v = (z: number) => z.toFixed(4), X = (q: Pt2) => [v(q[0]), v(q[1])];
  for (const p of shapes) {
    o.push('0', 'POLYLINE', '8', 'CUT', '66', '1', '70', '1', '10', '0', '20', '0', '30', '0');
    p.cut.forEach((q) => { const [a, c] = X(q); o.push('0', 'VERTEX', '8', 'CUT', '10', a, '20', c, '30', '0'); });
    o.push('0', 'SEQEND', '8', 'CUT');
    for (const [m, n] of p.bends) { const a = X(m), c = X(n); o.push('0', 'LINE', '8', 'BEND', '10', a[0], '20', a[1], '30', '0', '11', c[0], '21', c[1], '31', '0'); }
  }
  o.push('0', 'ENDSEC', '0', 'EOF');
  return o.join('\r\n') + '\r\n';
}

/** One fitting: the full count of every piece, laid out without overlap. */
export function dxf(b: Fitting): string {
  const shapes: Shape2D[] = [];
  let x = 0, y = 0, row = 0;
  for (const p of b.P)
    for (let i = 0; i < p.qty; i++) {
      if (x && x + p.w > 120) { x = 0; y += row + 1; row = 0; }
      const dx = x - p.x, dy = y - p.y, at = (q: Pt2): Pt2 => [q[0] + dx, q[1] + dy];
      shapes.push({ cut: p.cut.map(at), bends: p.bends.map((l) => l.map(at)) });
      x += p.w + 1;
      row = Math.max(row, p.h);
    }
  return dxfShapes(shapes);
}
