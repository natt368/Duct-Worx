import { calc, key, type Calc } from './calc';
import { TY, make, type Fitting } from './fittings';
import { whole } from './format';
import { heatBtuh, parseSize } from './sizing';
import { ITEM_NAME, WEIGHT_PER_FT2, type Params, type Project, type Room } from './types';

export interface JobFitting { type: string; label: string; qty: number; par: Params; b?: Fitting; err?: string }

/** Every fitting in the job: the ones on the plan, then the extra ones. */
export function jobFittings(p: Project, c: Calc = calc(p)): JobFitting[] {
  return [
    ...Object.values(c.F).sort((a, b) => (a.label < b.label ? -1 : 1)),
    ...p.extraFittings.map((q, i) => ({ ...q, label: q.name || TY[q.type].n + ' ' + (i + 1) })),
  ].map((q) => {
    const base = { type: q.type, label: q.label, qty: q.qty, par: q.par };
    try { return { ...base, b: make(q.type, q.par, p.settings) }; }
    catch (x) { return { ...base, err: (x as Error).message }; }
  });
}

export type MatRow = [item: string, amount: string, weight: string];
export function materials(p: Project, c: Calc): MatRow[] {
  const s = p.settings, lb = WEIGHT_PER_FT2[s.gauge], by: Record<string, { l: number; n: number; d: number; c: number }> = {};
  let tot = 0;
  c.E.forEach((e) => {
    const b = (by[e.s.t] ??= { l: 0, n: 0, d: e.s.de, c: e.s.r ? (Math.PI * e.s.w) / 12 : (e.s.w + e.s.h!) / 6 });
    b.l += e.net;
    b.n += Math.ceil(e.net / 5 - 0.01);
  });
  c.risers.forEach((v) => {
    const b = (by[v.s.t] ??= { l: 0, n: 0, d: v.s.de, c: v.s.r ? (Math.PI * v.s.w) / 12 : (v.s.w + v.s.h!) / 6 });
    b.l += v.net;
    b.n += Math.ceil(v.net / 5 - 0.01);
  });
  const wt = (x: number) => { tot += x * lb; return whole(x * lb) + ' lb'; };
  const rows: MatRow[] = [
    ...Object.entries(by).sort((a, b) => b[1].d - a[1].d).map(([t, b]): MatRow => [t + ' duct', `${+b.l.toFixed(1)} ft (${b.n} × 5 ft joints)`, wt(b.l * b.c)]),
    ...jobFittings(p, c).map((q): MatRow => [q.label + (q.err ? ' (cannot be drawn: check its sizes)' : ''), String(q.qty), q.b ? wt((q.b.area / 144) * q.qty) : '']),
    ...Object.entries(c.counts).sort().map(([t, n]): MatRow => [t, String(n), '']),
    ...(['out', 'unit', 'fan'] as const).map((t): MatRow => [ITEM_NAME[t], String(p.items.filter((i) => i.type === t).length), '']).filter((x) => x[1] !== '0'),
  ];
  if (tot) rows.push([`Sheet metal total, ${s.gauge} ga`, whole(tot / lb) + ' ft²', whole(tot) + ' lb']);
  return rows;
}

export type Target = { kind: 'duct' | 'item' | 'room'; id: string };

export interface RoomAir { area: number; ceiling: number; volume: number; target: number; supplied: number; short: boolean }
/** An outlet belongs to the first room it sits in. */
export function roomAir(p: Project, c: Calc, room: Room): RoomAir {
  const inside = (i: { x: number; y: number }, r: Room) => i.x >= r.x && i.x <= r.x + r.w && i.y >= r.y && i.y <= r.y + r.h;
  const area = room.w * room.h, ceiling = room.ceiling ?? p.settings.wallHeight, volume = area * ceiling;
  const target = Math.round(room.ach ? (volume * room.ach) / 60 : (room.cfm ?? 0));
  const supplied = p.items.filter((i) => i.type === 'out' && c.N[key(i)]?.hit && p.rooms.find((r) => inside(i, r)) === room).reduce((a, i) => a + i.cfm, 0);
  return { area, ceiling, volume, target, supplied, short: target > 0 && supplied < target };
}

/** Outline in 3D of a level section of duct: [x0,x1,y0,y1,z0,z1] in feet. */
const solidBox = (e: Calc['E'][number]): number[] => {
  const xs = e.poly.map((q) => q.x), ys = e.poly.map((q) => q.y), h = (e.s.h ?? e.s.w) / 24;
  return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), e.z - h, e.z + h];
};
/** Pairs of level ducts that pass through each other without being joined. */
export function clashes(c: Calc): [string, string][] {
  const out: [string, string][] = [], boxes = c.E.map(solidBox);
  const joints = c.E.map((e) => [key(e.a), key(e.b)]);
  for (let i = 0; i < c.E.length; i++)
    for (let j = i + 1; j < c.E.length; j++) {
      if (joints[i].some((k) => joints[j].includes(k))) continue;
      const a = boxes[i], b = boxes[j];
      if ([0, 2, 4].every((k) => a[k] < b[k + 1] - 0.02 && b[k] < a[k + 1] - 0.02)) out.push([c.E[i].duct, c.E[j].duct]);
    }
  return out;
}
export interface Problem { text: string; targets: Target[] }
export interface Summary {
  delivered: number; exhaust: number; unit: number; ductLength: number; worst: number;
  problems: Problem[]; ok: string; heat: string;
}

export function summarize(p: Project, c: Calc): Summary {
  const s = p.settings;
  const sum = (t: string) => p.items.filter((i) => i.type === t).reduce((a, i) => a + i.cfm, 0);
  const unit = sum('unit'), exhaust = sum('fan'), outs = p.items.filter((i) => i.type === 'out');
  const live = outs.filter((o) => c.N[key(o)].hit), dead = outs.filter((o) => !c.N[key(o)].hit);
  const delivered = live.reduce((a, o) => a + o.cfm, 0);
  const units = p.items.filter((i) => i.type === 'unit');
  const w: Problem[] = [];
  const say = (text: string, targets: Target[] = []) => w.push({ text, targets });
  const items = (l: { id: string }[]): Target[] => l.map((i) => ({ kind: 'item', id: i.id }));
  const ducts = (l: { duct: string }[]): Target[] => [...new Set(l.map((e) => e.duct))].map((id) => ({ kind: 'duct', id }));
  const many = (n: number, one: string, more: string) => (n > 1 ? more : one);

  if (!units.length) say('Place a makeup air unit so the ducts have a source.');
  if (dead.length) say(`${dead.length} outlet${many(dead.length, ' is', 's are')} not connected to the unit (shown in red).`, items(dead));
  if (units.length && outs.length && unit !== delivered)
    say(delivered > unit ? `Outlets ask for ${whole(delivered - unit)} CFM more than the unit delivers.` : `The unit has ${whole(unit - delivered)} CFM not assigned to a connected outlet.`, items(units));
  if (!exhaust) say('Add your exhaust fans to compare makeup air with exhaust.');
  else if (delivered < exhaust) say(`Makeup is ${whole(exhaust - delivered)} CFM short of exhaust, so the building will pull in outside air through doors and cracks.`, items(p.items.filter((i) => i.type === 'fan')));
  const idle = c.E.filter((e) => !e.used || !e.q);
  if (idle.length) say('Dashed ducts carry no air. Connect them, add an outlet, or delete them.', ducts(idle));
  const fast = c.E.filter((e) => e.v > s.maxVelocity * 1.02);
  if (fast.length) say(`${fast.length} section${many(fast.length, ' runs', 's run')} faster than ${whole(s.maxVelocity)} ft/min, up to ${whole(Math.max(...fast.map((e) => e.v)))}. Use a bigger size.`, ducts(fast));
  const tight = c.E.filter((e) => e.tight);
  if (tight.length) say(`${tight.length} section${many(tight.length, ' is', 's are')} too short for the fittings on ${many(tight.length, 'it', 'them')}. Lengthen the run, or shorten the fitting in Fittings.`, ducts(tight));
  const badOpen = p.items.filter((i) => (i.open && !parseSize(i.open)) || (i.out && !parseSize(i.out)));
  if (badOpen.length) say('An opening size could not be read. Type it like 14 or 20x12.', items(badOpen));
  const stacked = p.items.filter((i, n) => p.items.some((j, m) => m < n && j.type === i.type && Math.hypot(i.x - j.x, i.y - j.y) < 0.5));
  if (stacked.length) say('Two of the same item sit on one spot, so its air is counted twice. Delete the extra one.', items(stacked));
  const outside = (q: { x: number; y: number }) => q.x < -0.01 || q.y < -0.01 || q.x > s.length + 0.01 || q.y > s.width + 0.01;
  const gone: Target[] = [
    /* fans and makeup units outside the walls are where they usually are, and so is the duct that reaches one */
    ...items(p.items.filter((i) => i.type === 'out' && outside(i))),
    ...ducts(p.ducts.filter((d) => [{ x: d.x1, y: d.y1 }, { x: d.x2, y: d.y2 }].some((z) => outside(z) && !p.items.some((i) => i.type === 'unit' && i.x === z.x && i.y === z.y))).map((d) => ({ duct: d.id }))),
    ...p.rooms.filter((q) => outside(q) || outside({ x: q.x + q.w, y: q.y + q.h })).map((q): Target => ({ kind: 'room', id: q.id })),
  ];
  if (gone.length) say('Part of the job is outside the building walls. Check the building size in Settings, or move it in.', gone);
  const wrong = jobFittings(p, c).filter((q) => q.err);
  if (wrong.length) say(`${wrong.length} fitting${many(wrong.length, '', 's')} cannot be drawn, so no pattern or cut file is made for ${many(wrong.length, 'it', 'them')}: ${wrong.map((q) => q.label).join('; ')}.`);
  if (c.loop) say('Two ducts form a loop, so airflow there is only a guess. Remove one link.');
  const over = c.E.filter((e) => {
    const half = (e.s.h ?? e.s.w) / 24, mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
    const room = p.rooms.find((r) => mid.x > r.x && mid.x < r.x + r.w && mid.y > r.y && mid.y < r.y + r.h);
    return e.z + half > Math.min(s.wallHeight, room?.ceiling ?? s.wallHeight) + 0.001 || e.z - half < 0;
  });
  if (over.length) say(`${over.length} section${many(over.length, ' goes', 's go')} above the ceiling or wall height, or into the floor. Change the duct height.`, ducts(over));
  const hit = clashes(c);
  if (hit.length) say(`${hit.length} place${many(hit.length, '', 's')} where two ducts run into each other. Raise or lower one of them.`, ducts(hit.flat().map((duct) => ({ duct }))));
  const short = c.risers.filter((v) => v.tight);
  if (short.length) say(`${short.length} height change${many(short.length, ' is', 's are')} too small for the elbows. Make the difference bigger, or remove it.`, ducts(short));
  for (const room of p.rooms) {
    const a = roomAir(p, c, room);
    if (a.short) say(`${room.name || 'A room'} is short: ${whole(a.supplied)} of ${whole(a.target)} CFM.`, [{ kind: 'room', id: room.id }]);
  }

  const rise = (s.supplyTemp - s.outsideTemp) * 1.8;
  return {
    delivered, exhaust, unit, worst: c.worst, ductLength: c.E.reduce((a, e) => a + e.net, 0) + c.risers.reduce((a, v) => a + v.net, 0), problems: w,
    ok: `Everything is connected, and makeup ${delivered === exhaust ? 'matches' : 'covers'} exhaust${delivered > exhaust ? ' with ' + whole(delivered - exhaust) + ' CFM to spare' : ''}.`,
    heat: rise > 0 && delivered
      ? `Warming ${whole(delivered)} CFM from ${s.outsideTemp} °C to ${s.supplyTemp} °C takes about ${whole(Math.round(heatBtuh(delivered, s.outsideTemp, s.supplyTemp) / 1000) * 1000)} BTU/h of heat into the air.`
      : 'No heating needed at these numbers.',
  };
}
