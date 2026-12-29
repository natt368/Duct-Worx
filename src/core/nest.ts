/* Fitting pieces arranged on 4 ft wide sheets. Each piece is packed by the rectangle round it, in shelves. */
import { polyArea, type Pt2 } from './fittings';
import type { JobFitting } from './report';

export const SHEET_WIDTH = 48;
/** clear space between pieces, inches */
const GAP = 0.25;
export interface Placed { label: string; name: string; cut: Pt2[]; bends: Pt2[][]; x: number; y: number; w: number; h: number }
export interface Layout { length: number; sheets: Placed[][]; tooBig: string[]; waste: number }

export function nest(fittings: JobFitting[], length: number): Layout {
  const todo: (Placed & { area: number })[] = [], tooBig: string[] = [];
  for (const q of fittings)
    for (const p of q.b?.P ?? []) {
      if (p.hole) continue; /* a marking template, not a part to cut */
      const count = p.qty * q.qty;
      /* lie the long way along the sheet, turning a quarter turn when needed */
      const fits = (w: number, h: number) => w <= length + 1e-6 && h <= SHEET_WIDTH + 1e-6;
      const turn = p.h > p.w ? fits(p.h, p.w) : !fits(p.w, p.h) && fits(p.h, p.w);
      const [w, h] = turn ? [p.h, p.w] : [p.w, p.h];
      if (!fits(w, h)) { tooBig.push(`${q.label}, ${p.name.toLowerCase()} (×${count})`); continue; }
      const at = ([x, y]: Pt2): Pt2 => (turn ? [p.y + p.h - y, x - p.x] : [x - p.x, y - p.y]);
      const part = { label: q.label, name: p.name, cut: p.cut.map(at), bends: p.bends.map((l) => l.map(at)), x: 0, y: 0, w, h, area: polyArea(p.cut) };
      for (let i = 0; i < count; i++) todo.push({ ...part });
    }
  todo.sort((a, b) => b.h - a.h || b.w - a.w);
  const sheets: Placed[][] = [], shelves: { sheet: number; y: number; h: number; x: number }[] = [];
  let used = 0;
  for (const p of todo) {
    let shelf = shelves.find((s) => s.x + p.w <= length + 1e-6 && p.h <= s.h + 1e-6);
    if (!shelf) {
      const top = (i: number) => shelves.filter((s) => s.sheet === i).reduce((a, s) => Math.max(a, s.y + s.h + GAP), 0);
      let sheet = sheets.findIndex((_, i) => top(i) + p.h <= SHEET_WIDTH + 1e-6);
      if (sheet < 0) sheet = sheets.push([]) - 1;
      shelf = { sheet, y: top(sheet), h: p.h, x: 0 };
      shelves.push(shelf);
    }
    const dx = shelf.x, dy = shelf.y, at = ([x, y]: Pt2): Pt2 => [x + dx, y + dy];
    const { area, ...part } = p;
    sheets[shelf.sheet].push({ ...part, x: dx, y: dy, cut: p.cut.map(at), bends: p.bends.map((l) => l.map(at)) });
    shelf.x += p.w + GAP;
    used += area;
  }
  return { length, sheets, tooBig, waste: sheets.length ? 1 - used / (sheets.length * length * SHEET_WIDTH) : 0 };
}
