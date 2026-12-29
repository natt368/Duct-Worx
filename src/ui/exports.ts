import { calc } from '../core/calc';
import { fittingSheet, materialSheets, planSheet } from '../core/draw';
import { dxf } from '../core/dxf';
import type { Fitting } from '../core/fittings';
import { safeName, slug } from '../core/format';
import { pdf } from '../core/pdf';
import { jobFittings, materials, type JobFitting } from '../core/report';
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
  download(name, pdf([planSheet(p, c, date), ...materialSheets(materials(p, c)), ...drawn(p).map((q) => fittingSheet(q, p, date))]), 'application/pdf');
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
