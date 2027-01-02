import { calc } from '../core/calc';
import { materialCsv } from '../core/csv';
import { fittingSheet, materialSheets, metalSheet, planSheet, viewSheet } from '../core/draw';
import { dxf, dxfShapes } from '../core/dxf';
import type { Fitting, Pt2 } from '../core/fittings';
import { safeName, slug } from '../core/format';
import { nest } from '../core/nest';
import { pdf } from '../core/pdf';
import { jobFittings, materials, summarize, type JobFitting } from '../core/report';
import { writeProject } from '../core/schema';
import type { Project } from '../core/types';
import { zip } from '../core/zip';
import { download, today } from './files';

type Drawn = JobFitting & { b: Fitting };
const drawn = (p: Project): Drawn[] => jobFittings(p).filter((q): q is Drawn => !!q.b);

export function projectFile(p: Project): string {
  const name = safeName(p.name) + '.ductworx';
  download(name, writeProject(p), 'application/json');
  return name;
}

export function jobPdf(p: Project): string {
  const c = calc(p), date = today();
  const name = slug(p.name) + '-drawings.pdf';
  const l = nest(jobFittings(p, c), p.settings.sheet);
  download(name, pdf([planSheet(p, c, date), viewSheet(p, c, date), ...materialSheets(materials(p, c)), ...drawn(p).map((q) => fittingSheet(q, p, date)), ...l.sheets.map((_, i) => metalSheet(l, i, p.settings.gauge))]), 'application/pdf');
  return name;
}

export function fittingPdf(p: Project, q: Drawn): string {
  const name = slug(q.label) + '.pdf';
  download(name, pdf([fittingSheet(q, p, today())]), 'application/pdf');
  return name;
}

export function fittingDxf(q: Drawn): string {
  const name = slug(q.label) + (q.qty > 1 ? '-make-' + q.qty : '') + '.dxf';
  download(name, dxf(q.b), 'image/vnd.dxf');
  return name;
}

/** Saves one DXF directly, or a zip when there are several. */
export function allDxf(p: Project): string {
  const l = drawn(p);
  if (!l.length) throw Error('No fittings in this job yet.');
  if (l.length === 1) return fittingDxf(l[0]);
  const seen: Record<string, number> = {};
  const files = l.map((q): [string, string] => {
    let n = slug(q.label);
    seen[n] = (seen[n] || 0) + 1;
    if (seen[n] > 1) n += '-' + seen[n];
    return [n + (q.qty > 1 ? '-make-' + q.qty : '') + '.dxf', dxf(q.b)];
  });
  const name = slug(p.name) + '-patterns.zip';
  download(name, zip(files), 'application/zip');
  return name;
}

/** The material list on its own, to print or send to a supplier. */
export function materialsPdf(p: Project): string {
  const name = slug(p.name) + '-materials.pdf', date = today();
  download(name, pdf(materialSheets(materials(p, calc(p)), `${p.name}${p.customer ? ', ' + p.customer : ''}: material list, ${date}`)), 'application/pdf');
  return name;
}

export function materialsCsv(p: Project): string {
  const name = slug(p.name) + '-materials.csv';
  download(name, materialCsv(materials(p, calc(p))), 'text/csv;charset=utf-8');
  return name;
}

/** All sheets in one file, side by side with space between them. Only pieces are drawn, not the sheet edge. */
export function sheetsDxf(p: Project): string {
  const l = nest(jobFittings(p), p.settings.sheet);
  if (!l.sheets.length) throw Error('No fittings in this job yet.');
  const name = slug(p.name) + '-sheets.dxf';
  const shapes = l.sheets.flatMap((sheet, i) => {
    const at = ([x, y]: Pt2): Pt2 => [x + i * (l.length + 10), y];
    return sheet.map((q) => ({ cut: q.cut.map(at), bends: q.bends.map((b) => b.map(at)) }));
  });
  download(name, dxfShapes(shapes), 'image/vnd.dxf');
  return name;
}

/** What to tell the owner before these files go to the shop. Empty when there is nothing to say. */
export function exportWarnings(p: Project, kind: 'pdf' | 'patterns' | 'sheets' | 'list'): string {
  const c = calc(p), all = jobFittings(p, c), said: string[] = [];
  const out = all.filter((q) => q.err).map((q) => q.label);
  if (out.length) said.push(`Left out, cannot be drawn: ${out.join('; ')}.`);
  if (kind === 'sheets' || kind === 'pdf') {
    const big = nest(all, p.settings.sheet).tooBig;
    if (big.length) said.push(`Not on any sheet, too big: ${big.join('; ')}.`);
  }
  const n = summarize(p, c).problems.length;
  if (n) said.push(`This job still has ${n} thing${n > 1 ? 's' : ''} to check (bottom right).`);
  return said.join(' ');
}
