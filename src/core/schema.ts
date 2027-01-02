/* The project file: checking, upgrading old versions, and reading prototype files. */
import { z } from 'zod';
import { TY } from './fittings';
import { FACES, JOINS, ROOM_USES, newId, type Project, type Settings, HEADINGS } from './types';

export const DEFAULTS: Settings = {
  length: 94, width: 50, wallHeight: 16, shape: 'rect', maxDuctHeight: 14, friction: 0.05, maxVelocity: 1200,
  ductElevation: 13, gauge: 24, seam: 0.5, end: 1, outsideTemp: -35, supplyTemp: 18, snap: 1, bendOn: false, kFactor: 0.45, bendRadius: 0.06, sheet: 120,
};
export const LIMITS: Record<string, [number, number]> = {
  length: [10, 600], width: [10, 600], wallHeight: [7, 60], maxDuctHeight: [6, 60], friction: [0.02, 0.5],
  maxVelocity: [300, 8000], ductElevation: [0, 60], seam: [0, 3], end: [0, 6], outsideTemp: [-60, 40], supplyTemp: [-20, 60], snap: [0, 120], kFactor: [0.2, 0.5], bendRadius: [0, 0.5],
};
export const GAUGES = [26, 24, 22, 20, 18];

const num = z.number().finite();
const text = z.string().max(500);
const limited = (k: keyof Settings) => num.min(LIMITS[k][0]).max(LIMITS[k][1]).default(DEFAULTS[k] as number);
const id = z.string().min(1).max(100);
const coord = num.min(-10000).max(10000);
const shape = z.enum(['round', 'rect']);
const params = z.record(z.string(), num);
/* below 0 is under the floor, through a hole in it */
const height = num.min(-20).max(60).optional();

const projectSchema = z.object({
  app: z.literal('DUCT WORX'),
  version: z.literal(3),
  id,
  name: text,
  customer: text.default(''),
  created: text,
  modified: text,
  settings: z.object({
    length: limited('length'), width: limited('width'), wallHeight: limited('wallHeight'), shape: shape.default('rect'),
    maxDuctHeight: limited('maxDuctHeight'), friction: limited('friction'), maxVelocity: limited('maxVelocity'),
    ductElevation: limited('ductElevation'), gauge: z.number().refine((g) => GAUGES.includes(g)).default(24),
    seam: limited('seam'), end: limited('end'), outsideTemp: limited('outsideTemp'), supplyTemp: limited('supplyTemp'), snap: limited('snap'),
    bendOn: z.boolean().default(false), kFactor: limited('kFactor'), bendRadius: limited('bendRadius'),
    sheet: z.union([z.literal(96), z.literal(120)]).default(120),
    system: z.literal('dust').optional(), join: z.enum(JOINS).optional(), branch: z.enum(['tee', 'wye']).optional(), running: z.number().int().min(1).max(50).optional(),
    minBranch: num.min(1000).max(8000).optional(), minMain: num.min(1000).max(8000).optional(), joint: num.min(1).max(40).optional(), units: z.literal('ft').optional(),
  }),
  rooms: z.array(z.object({ id, name: text, x: coord, y: coord, w: num.positive().max(10000), h: num.positive().max(10000),
    ceiling: num.min(1).max(60).optional(), use: z.enum(ROOM_USES).optional(), cfm: num.min(0).max(1e7).optional(), ach: num.min(0).max(1000).optional() })).max(2000),
  openings: z.array(z.object({ id, name: text, x: coord, y: coord, width: num.positive().max(1000), vertical: z.boolean(), kind: z.enum(['door', 'overhead', 'window', 'louver', 'floor']).optional(), height: num.positive().max(60).optional(), sill: num.min(0).max(60).optional(), flow: z.enum(['in', 'out']).optional() })).max(2000).default([]),
  ducts: z.array(z.object({ id, x1: coord, y1: coord, x2: coord, y2: coord, size: text.optional(), shape: shape.optional(), z: height, z2: height, flex: z.literal(true).optional(), second: z.literal(true).optional() })).max(5000),
  items: z.array(z.object({ id, type: z.enum(['unit', 'out', 'fan', 'damper']), x: coord, y: coord, cfm: num.min(0).max(1e7), name: text, open: text.optional(), z: height, dir: z.enum(HEADINGS).optional(), out: text.optional(), w: num.min(0.5).max(100).optional(), d: num.min(0.5).max(100).optional(), h: num.min(0.5).max(100).optional(), binD: num.min(4).max(120).optional(), binH: num.min(4).max(240).optional(), top: z.literal(true).optional(), binX: coord.optional(), binY: coord.optional(), face: z.enum(FACES).optional() })).max(5000),
  fittingOverrides: z.record(z.string(), params).default({}),
  joins: z.record(z.string(), z.enum(JOINS)).optional(),
  notes: z.record(z.string(), z.string().max(2000)).optional(),
  extraFittings: z.array(z.object({ id, type: z.string().refine((t) => Object.hasOwn(TY, t)), name: text, qty: num.int().min(1).max(999), par: params, note: z.string().max(2000).optional(), join: z.enum(JOINS).optional(), at: z.object({ x: coord, y: coord, z: height, turn: num.min(-360).max(360).optional() }).optional() })).max(2000).default([]),
  /* only a picture held inside the file is accepted, never an address to fetch */
  background: z.object({
    data: z.string().max(12_000_000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/),
    w: num.positive().max(10000), h: num.positive().max(10000), x: coord, y: coord, ftPerPx: num.positive().max(1000), fade: num.min(0.1).max(1),
  }).nullable().default(null),
});

/* One entry per old version: turns version n into version n+1. */
const MIGRATIONS: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {
  /* version 2 added heights and room settings, all optional */
  1: (old) => ({ ...old, version: 2 }),
  /* version 3 added the floor plan picture, sheet size and bend allowance */
  2: (old) => ({ ...old, version: 3 }),
};
const CURRENT = 3;

export function newProject(name: string, patch: Partial<Settings> = {}, customer = '', now = new Date().toISOString()): Project {
  return {
    app: 'DUCT WORX', version: CURRENT, id: newId(), name, customer, created: now, modified: now,
    settings: { ...DEFAULTS, ...patch },
    rooms: [], openings: [], ducts: [], items: [], fittingOverrides: {}, extraFittings: [], background: null,
  };
}

type Loose = Record<string, any>;
function fromPrototype(p: Loose, name: string): Project {
  const s: Loose = p.set ?? {};
  const n = (v: unknown, d: number, a = -10000, b = 1e6) => (v !== '' && v != null && isFinite(v as number) ? Math.min(b, Math.max(a, Number(v))) : d);
  const lim = (k: string, v: unknown, d: number) => n(v, d, ...LIMITS[k]);
  const out = newProject(String(p.job || name), {
    length: lim('length', s.w, 80), width: lim('width', s.h, 50), shape: s.shape === 'rect' ? 'rect' : 'round',
    maxDuctHeight: lim('maxDuctHeight', s.tall, 14), friction: lim('friction', s.fr, 0.08), maxVelocity: lim('maxVelocity', s.vel, 1200),
    gauge: GAUGES.includes(Number(s.ga)) ? Number(s.ga) : 24, seam: lim('seam', s.seam, 0.5), end: lim('end', s.end, 1),
    outsideTemp: lim('outsideTemp', s.tout, -35), supplyTemp: lim('supplyTemp', s.tin, 18),
  });
  const list = (v: unknown): Loose[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  const nums = (q: unknown) => Object.fromEntries(Object.entries((q as Loose) || {}).filter((e): e is [string, number] => typeof e[1] === 'number' && isFinite(e[1])));
  out.rooms = list(p.rooms).map((r) => ({ id: newId(), name: String(r.name || ''), x: n(r.x, 0), y: n(r.y, 0), w: n(r.w, 5, 0.5), h: n(r.h, 5, 0.5) }));
  out.ducts = list(p.ducts).map((d) => ({
    id: newId(), x1: n(d.x1, 0), y1: n(d.y1, 0), x2: n(d.x2, 0), y2: n(d.y2, 0),
    ...(d.size ? { size: String(d.size) } : {}), ...(d.shape === 'round' || d.shape === 'rect' ? { shape: d.shape } : {}),
  }));
  out.items = list(p.items).filter((i) => ['unit', 'out', 'fan'].includes(i.t)).map((i) => ({
    id: newId(), type: i.t, x: n(i.x, 0), y: n(i.y, 0), cfm: n(i.cfm, 0, 0), name: String(i.name || ''), ...(i.open ? { open: String(i.open) } : {}),
  }));
  out.extraFittings = list(p.shop).filter((q) => Object.hasOwn(TY, q.type)).map((q) => ({ id: newId(), type: q.type, name: String(q.name || ''), qty: Math.round(n(q.qty, 1, 1, 999)), par: nums(q.par) }));
  out.fittingOverrides = Object.fromEntries(Object.entries((p.fo as Loose) || {}).map(([k, v]) => [k, nums(v)]));
  return out;
}

export class ProjectFileError extends Error {}

/** Reads any project text. Throws ProjectFileError with a plain message, and changes nothing. */
export function readProject(source: string, fallbackName = 'Imported project'): Project {
  let raw: Loose;
  try { raw = JSON.parse(source); }
  catch { throw new ProjectFileError('This file is damaged or is not a DUCT WORX project: it cannot be read.'); }
  if (!raw || typeof raw !== 'object') throw new ProjectFileError('This is not a DUCT WORX project file.');
  if (raw.app === undefined && raw.set && Array.isArray(raw.ducts) && Array.isArray(raw.items)) return projectSchema.parse(fromPrototype(raw, fallbackName));
  if (raw.app !== 'DUCT WORX') throw new ProjectFileError('This is not a DUCT WORX project file.');
  if (typeof raw.version !== 'number') throw new ProjectFileError('This project file has no version number.');
  if (raw.version > CURRENT) throw new ProjectFileError('This project was saved by a newer DUCT WORX. Reload the site to update, then try again.');
  for (let v = raw.version; v < CURRENT; v++) raw = MIGRATIONS[v](raw) as Loose;
  const r = projectSchema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new ProjectFileError(`This project file is damaged (${i.path.join('.') || 'file'}: ${i.message}). Nothing was changed.`);
  }
  return r.data;
}

export const writeProject = (p: Project): string => JSON.stringify(p, null, 2) + '\n';
