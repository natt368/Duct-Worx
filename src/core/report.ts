import { calc, key, type Calc } from './calc';
import { TY, make, type Fitting } from './fittings';
import { whole } from './format';
import { heatBtuh, parseSize } from './sizing';
import { ITEM_NAME, WEIGHT_PER_FT2, type Params, type Project } from './types';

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

export type Target = { kind: 'duct' | 'item'; id: string };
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
  const badOpen = p.items.filter((i) => i.open && !parseSize(i.open));
  if (badOpen.length) say('An opening size could not be read. Type it like 14 or 20x12.', items(badOpen));
  if (c.loop) say('Two ducts form a loop, so airflow there is only a guess. Remove one link.');

  const rise = (s.supplyTemp - s.outsideTemp) * 1.8;
  return {
    delivered, exhaust, unit, worst: c.worst, ductLength: c.E.reduce((a, e) => a + e.net, 0), problems: w,
    ok: `Everything is connected, and makeup ${delivered === exhaust ? 'matches' : 'covers'} exhaust${delivered > exhaust ? ' with ' + whole(delivered - exhaust) + ' CFM to spare' : ''}.`,
    heat: rise > 0 && delivered
      ? `Warming ${whole(delivered)} CFM from ${s.outsideTemp} °C to ${s.supplyTemp} °C takes about ${whole(Math.round(heatBtuh(delivered, s.outsideTemp, s.supplyTemp) / 1000) * 1000)} BTU/h of heat into the air.`
      : 'No heating needed at these numbers.',
  };
}
