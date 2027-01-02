import { calc, key, type Calc , heading } from './calc';
import { TY, make, type Fitting } from './fittings';
import { feet, inch, whole } from './format';
import { heatBtuh, parseSize } from './sizing';
import { binName, dustBin, housing, itemName, toFace, WEIGHT_PER_FT2, type Item, type Join, type Params, type Project, type Room } from './types';

export interface JobFitting { type: string; label: string; qty: number; par: Params; join?: Join; note?: string; b?: Fitting; err?: string; extra?: string }

/** Every fitting in the job: the ones on the plan, then the extra ones. */
export function jobFittings(p: Project, c: Calc = calc(p)): JobFitting[] {
  return [
    ...Object.values(c.F).sort((a, b) => (a.label < b.label ? -1 : 1)),
    ...p.extraFittings.map((q, i) => ({ ...q, label: q.name || TY[q.type].n + ' ' + (i + 1), extra: q.id })),
  ].map((q) => {
    const join = ('extra' in q ? (q as { join?: Join }).join : p.joins?.[q.label]) ?? p.settings.join;
    const note = ('extra' in q ? (q as { note?: string }).note : p.notes?.[q.label])?.trim();
    const base = { type: q.type, label: q.label, qty: q.qty, par: q.par, ...(join && { join }), ...(note && { note }), ...('extra' in q && { extra: q.extra as string }) };
    try {
      const b = make(q.type, q.par, p.settings);
      /* so it shows on screen and on the shop drawing */
      if (join) { b.K = [...b.K, ['Connection', join]]; b.M = withJoin(b.M, join); }
      if (note) b.K = [...b.K, ['Note', note]];
      return { ...base, b };
    }
    catch (x) { return { ...base, err: (x as Error).message }; }
  });
}

/** Each open end's label on a fitting picture also says how it joins: 6" dia., drawband */
export const withJoin = (M: Fitting['M'], join: string): Fitting['M'] => M.map(([at, t]) => [at, `${t}, ${join.toLowerCase()}`]);

export type MatRow = [item: string, amount: string, weight: string];
/** The material list, each fitting row with the fitting it stands for, so it can be opened. */
export interface MatLine { row: MatRow; fit?: { label: string; extra?: string } }
export const materials = (p: Project, c: Calc): MatRow[] => materialLines(p, c).map((l) => l.row);
export function materialLines(p: Project, c: Calc): MatLine[] {
  const s = p.settings, joint = s.joint ?? 10, lb = WEIGHT_PER_FT2[s.gauge];
  const by: Record<string, { l: number; n: number; d: number; c: number; cuts: number[] }> = {};
  let tot = 0;
  /* a short piece beside a fitting is cut with the run it continues */
  const short: Record<string, { s: Calc['extra'][number]['s']; len: number }> = {};
  for (const x of c.extra) (short[x.duct + '|' + x.s.t] ??= { s: x.s, len: 0 }).len += x.len;
  const count = (s: Calc['extra'][number]['s'], len: number) => {
    if (len <= 0.01) return;
    const b = (by[s.t] ??= { l: 0, n: 0, d: s.de, c: s.r ? (Math.PI * s.w) / 12 : (s.w + s.h!) / 6, cuts: [] });
    b.l += len;
    /* whole lengths for the long part of a run; what is left over is cut later from a shared length */
    const whole = Math.floor(len / joint + 0.001), rest = len - whole * joint;
    b.n += whole;
    if (rest > 0.01) b.cuts.push(rest);
  };
  /* sections of one straight pipe are added up before it is cut into lengths */
  const pipes = new Map<Calc['E'][number], { s: Calc['extra'][number]['s']; len: number }>();
  /* hose is bought by the foot, not in joints, and is not sheet metal */
  const hose: Record<string, { l: number; d: number }> = {};
  c.E.forEach((e) => {
    if (e.flex) { const h = (hose[e.s.t] ??= { l: 0, d: e.s.w }); h.l += e.net; return; }
    const k = e.duct + '|' + e.s.t, more = short[k]?.len ?? 0;
    delete short[k];
    const head = e.pipe ?? e, got = pipes.get(head);
    if (got) got.len += e.net + more; else pipes.set(head, { s: e.s, len: e.net + more });
  });
  pipes.forEach((x) => count(x.s, x.len));
  Object.values(short).forEach((x) => count(x.s, x.len));
  c.risers.forEach((v) => count(v.s, v.net));
  /* the leftover pieces of each size, longest first, each into the first length it fits: how a shop cuts its stock */
  for (const b of Object.values(by)) {
    const room: number[] = [];
    for (const cut of b.cuts.sort((x, y) => y - x)) {
      const i = room.findIndex((r) => r >= cut - 0.001);
      if (i < 0) room.push(joint - cut); else room[i] -= cut;
    }
    b.n += room.length;
  }
  let duct = 0;
  const wt = (x: number, straight = false) => { tot += x * lb; if (straight) duct += x; return whole(x * lb) + ' lb'; };
  const line = (row: MatRow, fit?: MatLine['fit']): MatLine => (fit ? { row, fit } : { row });
  const rows: MatLine[] = [
    ...Object.entries(by).sort((a, b) => b[1].d - a[1].d).map(([t, b]) => line([t + ' duct', `${feet(b.l)} (${b.n} × ${joint} ft joints)`, wt(b.l * b.c, true)])),
    ...Object.entries(hose).sort((a, b) => b[1].d - a[1].d).map(([t, h]) => line([`${t} ${s.system === 'dust' ? 'flex hose' : 'flex duct'}`, feet(Math.ceil(h.l)), ''])),
    ...jobFittings(p, c).map((q) => line([
      q.label + (q.join ? `, ${q.join.toLowerCase()}` : '') + (q.err ? ' (cannot be drawn: check its sizes)' : '') + (q.note ? `. Note: ${q.note}` : ''),
      String(q.qty), q.b ? wt((q.b.area / 144) * q.qty) : '',
    ], { label: q.label, ...(q.extra && { extra: q.extra }) })),
    ...Object.entries(c.counts).sort().map(([t, n]) => line([t, String(n), ''])),
    ...p.items.filter((i) => s.system === 'dust' && i.type === 'unit' && i.binD && i.binH).map((i) => line([`${binName(i)}, ${inch(i.binD!)} across × ${inch(i.binH!)} tall${i.name ? ', for ' + i.name : ''}`, '1', ''])),
    ...p.openings.filter((o) => o.kind === 'floor').map((o) => line([`Hole in the floor, ${inch(o.width * 12)} × ${inch((o.height ?? 2) * 12)}${o.name ? ', ' + o.name : ''} (cut on site)`, '1', ''])),
    /* outlets on an exhaust fan's duct are its grilles, not machines or supply outlets */
    ...(['out', 'grille', 'unit', 'fan'] as const).map((t) => line([t === 'grille' ? 'Exhaust grille' : itemName(s, t),
      String(p.items.filter((i) => (t === 'grille' ? i.type === 'out' && !!c.N[key(i)]?.fan : i.type === t && !(t === 'out' && c.N[key(i)]?.fan))).length), ''])).filter((x) => x.row[1] !== '0'),
  ];
  if (tot) {
    const fit = tot / lb - duct;
    /* flat stock for the fittings includes their seams; straight duct is its bare surface, no seams */
    if (fit > 0.01) rows.push(line([`Flat sheet for the fittings, ${s.gauge} ga (with seams)`, whole(fit) + ' ft²', whole(fit * lb) + ' lb']));
    if (duct > 0.01) rows.push(line([`Straight duct surface, ${s.gauge} ga (no seams)`, whole(duct) + ' ft²', whole(duct * lb) + ' lb']));
    /* the total is the lines as shown, so the numbers on the page add up */
    const shown = (fit > 0.01 ? Math.round(fit * lb) : 0) + (duct > 0.01 ? Math.round(duct * lb) : 0), area = (fit > 0.01 ? Math.round(fit) : 0) + (duct > 0.01 ? Math.round(duct) : 0);
    rows.push(line([`Sheet metal total, ${s.gauge} ga`, whole(area) + ' ft²', whole(shown) + ' lb']));
  }
  return rows;
}

export type Target = { kind: 'duct' | 'item' | 'room'; id: string };

export interface RoomAir { area: number; ceiling: number; volume: number; target: number; supplied: number; short: boolean }
/** An outlet belongs to the first room it sits in. */
export function roomAir(p: Project, c: Calc, room: Room): RoomAir {
  const inside = (i: { x: number; y: number }, r: Room) => i.x >= r.x && i.x <= r.x + r.w && i.y >= r.y && i.y <= r.y + r.h;
  const area = room.w * room.h, ceiling = room.ceiling ?? p.settings.wallHeight, volume = area * ceiling;
  const target = Math.round(room.ach ? (volume * room.ach) / 60 : (room.cfm ?? 0));
  const supplied = p.items.filter((i) => i.type === 'out' && c.N[key(i)]?.hit && !c.N[key(i)]?.fan && p.rooms.find((r) => inside(i, r)) === room).reduce((a, i) => a + i.cfm, 0);
  return { area, ceiling, volume, target, supplied, short: target > 0 && supplied < target };
}

/** Do two level sections overlap? Their outlines seen from above, tested edge by edge, and their heights. */
function overlap(a: Calc['E'][number], b: Calc['E'][number]): boolean {
  const half = (e: Calc['E'][number]) => (e.s.h ?? e.s.w) / 24;
  /* most pairs are far apart: a quick look at the boxes around them first */
  const box = (e: Calc['E'][number]) => { const x = e.poly.map((q) => q.x), y = e.poly.map((q) => q.y); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; };
  const [a0, a1, a2, a3] = box(a), [b0, b1, b2, b3] = box(b);
  if (a1 < b0 || b1 < a0 || a3 < b2 || b3 < a2) return false;
  if (!(a.z - half(a) < b.z + half(b) - 0.02 && b.z - half(b) < a.z + half(a) - 0.02)) return false;
  return [a.poly, b.poly].every((poly) => poly.every((p, i) => {
    const q = poly[(i + 1) % poly.length], n = Math.hypot(q.x - p.x, q.y - p.y);
    if (n < 1e-9) return true;
    const ax = -(q.y - p.y) / n, ay = (q.x - p.x) / n, span = (l: typeof poly) => l.map((v) => v.x * ax + v.y * ay);
    const u = span(a.poly), w = span(b.poly);
    return Math.min(...u) < Math.max(...w) - 0.02 && Math.min(...w) < Math.max(...u) - 0.02;
  }));
}
/** Pairs of level ducts that pass through each other without being joined. */
export function clashes(c: Calc): [string, string][] {
  const out: [string, string][] = [];
  const joints = c.E.map((e) => [key(e.a), key(e.b)]);
  /* the unit's two connections meet at its centre on the plan: only one lying along the other is wrong there */
  const atUnit = (k: string) => c.N[k]?.root;
  const along = (e: Calc['E'][number], k: string) => (key(e.a) === k ? heading(e.a, e.b) : heading(e.b, e.a));
  for (let i = 0; i < c.E.length; i++)
    for (let j = i + 1; j < c.E.length; j++) {
      const shared = joints[i].find((k) => joints[j].includes(k));
      if (shared) {
        if (!!c.E[i].second === !!c.E[j].second) continue;
        const u = along(c.E[i], shared), v = along(c.E[j], shared);
        if (atUnit(shared) && u.x * v.x + u.y * v.y < 0.9) continue;
      }
      if (overlap(c.E[i], c.E[j])) out.push([c.E[i].duct, c.E[j].duct]);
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
  const dust = s.system === 'dust';
  const sum = (t: string) => p.items.filter((i) => i.type === t).reduce((a, i) => a + i.cfm, 0);
  const unit = sum('unit'), exhaust = sum('fan'), outs = p.items.filter((i) => i.type === 'out');
  /* outlets on an exhaust fan's duct are grilles it pulls from: not makeup air */
  const grille = (o: Item) => !!c.N[key(o)]?.fan;
  const live = outs.filter((o) => c.N[key(o)].hit && !grille(o)), dead = outs.filter((o) => !c.N[key(o)].hit);
  /* with dust, only the machines running at once have to be moved */
  const delivered = dust ? p.items.filter((i) => i.type === 'unit').reduce((a, u) => a + (c.N[key(u)]?.sum ?? 0), 0) : live.reduce((a, o) => a + o.cfm, 0);
  const units = p.items.filter((i) => i.type === 'unit');
  const w: Problem[] = [];
  const say = (text: string, targets: Target[] = []) => w.push({ text, targets });
  const items = (l: { id: string }[]): Target[] => l.map((i) => ({ kind: 'item', id: i.id }));
  const ducts = (l: { duct: string }[]): Target[] => [...new Set(l.map((e) => e.duct))].map((id) => ({ kind: 'duct', id }));
  const many = (n: number, one: string, more: string) => (n > 1 ? more : one);

  if (!units.length) say(dust ? 'Place a dust collector so the ducts have somewhere to go.' : 'Place a makeup air unit so the ducts have a source.');
  if (dead.length) say(`${dead.length} ${dust ? 'machine' : 'outlet'}${many(dead.length, ' is', 's are')} not connected to the ${dust ? 'collector' : 'unit'} (shown in red).`, items(dead));
  if (dust) {
    /* each collector carries only its own duct */
    for (const u of units) {
      const need = c.N[key(u)]?.sum ?? 0;
      if (need > u.cfm) say(`The machines running at once need ${whole(need)} CFM, ${whole(need - u.cfm)} more than the collector is rated for.`, items([u]));
    }
    /* a machine below the main gets its own Y or collar on the drop */
    const dropped = new Set(c.risers.filter((v) => v.wye || v.collar).map((v) => key(v)));
    const onRun = live.filter((o) => (c.N[key(o)]?.kids.length ?? 0) > 0 && !dropped.has(key(o)));
    if (onRun.length) say(`${onRun.length} machine${many(onRun.length, ' sits', 's sit')} on the run itself, so no Y or branch is counted for ${many(onRun.length, 'it', 'them')}. Move ${many(onRun.length, 'it', 'them')} off to the side and draw a branch.`, items(onRun));
    const least = (e: Calc['E'][number]) => (e.flows.length > 1 ? s.minMain ?? 3500 : s.minBranch ?? 4000);
    /* an exhaust fan's duct carries no chips */
    const carry = c.E.filter((e) => !e.second && e.used && e.q && !e.to?.fan);
    const slow = carry.filter((e) => e.v < least(e) * 0.97);
    if (slow.length) say(`${slow.length} section${many(slow.length, ' is', 's are')} too slow to carry chips, down to ${whole(Math.min(...slow.map((e) => e.v)))} ft/min. Use a smaller size.`, ducts(slow));
    /* a main sized for the big machine can be too slow when only a small one is open */
    const alone = (e: Calc['E'][number]) => Math.min(...e.flows) / e.s.area;
    const settle = carry.filter((e) => !slow.includes(e) && e.flows.length > 1 && alone(e) < least(e) * 0.97);
    if (settle.length) say(`When only the smallest machine runs, the air in ${settle.length} main section${many(settle.length, '', 's')} drops to ${whole(Math.min(...settle.map(alone)))} ft/min and chips can settle. Open a second gate then, or use a smaller main.`, ducts(settle));
    const noPort = live.filter((o) => !o.open);
    if (noPort.length) say(`${noPort.length} machine${many(noPort.length, ' has', 's have')} no port size. Type it in so the branch matches the machine.`, items(noPort));
  } else if (units.length && outs.length && unit !== delivered)
    say(delivered > unit ? `Outlets ask for ${whole(delivered - unit)} CFM more than the unit delivers.` : `The unit has ${whole(unit - delivered)} CFM not assigned to a connected outlet.`, items(units));
  if (dust) { /* nothing to balance against */ }
  else if (!exhaust) say('Add your exhaust fans to compare makeup air with exhaust.');
  else if (delivered < exhaust) say(`Makeup is ${whole(exhaust - delivered)} CFM short of exhaust, so the building will pull in outside air through doors and cracks.`, items(p.items.filter((i) => i.type === 'fan')));
  const idle = c.E.filter((e) => !e.used || !e.q);
  if (idle.length) say('Dashed ducts carry no air. Connect them, add an outlet, or delete them. Their parts are in the materials list but are not final: connect them before ordering or cutting.', ducts(idle));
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
    /* fans, units and duct are often outside; an outlet, a machine or a room out there is usually a slip */
    ...items(p.items.filter((i) => i.type === 'out' && outside(i))),
    ...p.rooms.filter((q) => outside(q) || outside({ x: q.x + q.w, y: q.y + q.h })).map((q): Target => ({ kind: 'room', id: q.id })),
  ];
  if (gone.length) say('Part of the job is outside the building walls. Check the building size in Settings, or move it in.', gone);
  const wrong = jobFittings(p, c).filter((q) => q.err);
  if (wrong.length) say(`${wrong.length} fitting${many(wrong.length, '', 's')} cannot be drawn, so no pattern or cut file is made for ${many(wrong.length, 'it', 'them')}: ${wrong.map((q) => q.label).join('; ')}.`);
  const fits = Object.values(c.F);
  const byHand = fits.filter((f) => f.type === 'wye' && (['A', 'B', 'd'] as const).some((k) => Math.abs(f.par[k] - f.z[k]) > 1e-6));
  if (byHand.length) say(`Y sizes set by hand don't match the duct on the plan, and no reducer is listed between them: ${byHand.map((f) => `${f.label} is set to ${f.par.A}" × ${f.par.B}" × ${f.par.d}" (plan ${f.z.A}" × ${f.z.B}" × ${f.z.d}")`).join('; ')}. Size the duct to match, or press Reset to standard in Fittings.`);
  const spot = c.wyes.map((y) => key(y.at)), doubled = c.wyes.filter((y, i) => spot.indexOf(spot[i]) !== i);
  if (doubled.length) say('Two Y branches meet the main at one point and cannot be built that way. Move one branch further along the main.', ducts(doubled));
  const big = fits.filter((f) => (f.type === 'wye' && f.par.d > f.par.A) || (f.type === 'tap' && f.par.d > f.par.D));
  if (big.length) say(`A branch is bigger than the main it leaves (${big.map((f) => f.label).join('; ')}). Type a bigger size on that main, or neck the branch down with a reducer at the machine.`);
  if (c.plainTees.length) say(`${c.plainTees.length} branch${many(c.plainTees.length, '', 'es')} leave at a different height, so ${many(c.plainTees.length, 'it is', 'they are')} counted as a straight 90° tap, not a Y.`, ducts(c.plainTees.map((duct) => ({ duct }))));
  const unused = [...new Set([...Object.keys(p.fittingOverrides), ...Object.keys(p.notes ?? {}), ...Object.keys(p.joins ?? {})])].filter((k) => !c.F[k]);
  if (unused.length) say(`Hand settings, notes or connections are no longer used, because the fitting changed size: ${unused.join('; ')}. They are not on the drawings or the material list. Set them again on the fitting in Fittings.`);
  if (c.kinks.length) say(`The main bends a little where a branch leaves it (${c.kinks.map((k) => k.deg + '°').join(', ')}). No elbow is counted for that. Straighten the main, or move the bend away from the branch.`, ducts(c.kinks));
  if (c.skewed.length) say(`${c.skewed.length} angled branch${many(c.skewed.length, '', 'es')} on rectangular duct ${many(c.skewed.length, 'has', 'have')} only a square (90°) pattern. Lay ${many(c.skewed.length, 'it', 'them')} out on site.`, ducts(c.skewed.map((duct) => ({ duct }))));
  if (c.loop) say('Two ducts form a loop, so airflow there is only a guess. Remove one link.');
  const over = c.E.filter((e) => {
    const half = (e.s.h ?? e.s.w) / 24, mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
    const room = p.rooms.find((r) => mid.x > r.x && mid.x < r.x + r.w && mid.y > r.y && mid.y < r.y + r.h);
    const top = Math.max(e.z, e.z1), low = Math.min(e.z, e.z1);
    return top + half > Math.min(s.wallHeight, room?.ceiling ?? s.wallHeight) + 0.001 || (low - half < 0 && low + half > 0);
  });
  if (over.length) say(`${over.length} section${many(over.length, ' goes', 's go')} above the ceiling or wall height, or into the floor. Change the duct height.`, ducts(over));
  const hit = clashes(c);
  if (hit.length) say(`${hit.length} place${many(hit.length, '', 's')} where two ducts run into each other. Raise or lower one of them.`, ducts(hit.flat().map((duct) => ({ duct }))));
  const inside = c.E.filter((e) => {
    const u = units.find((i) => i.x === e.from.x && i.y === e.from.y);
    /* a duct out of the top of the box runs above it: a joint over the box is fine */
    if (!u || u.top) return false;
    const L = Math.hypot(e.end.x - e.from.x, e.end.y - e.from.y) || 1;
    return toFace(u, { x: (e.end.x - e.from.x) / L, y: (e.end.y - e.from.y) / L }) > e.len + 0.01;
  });
  for (const u of units) {
    const b = dustBin(u, u.z ?? c.E.find((e) => e.from.x === u.x && e.from.y === u.y)?.z ?? s.ductElevation, p);
    if (b && !b.clear) say('The dust bin has no room: not under the collector, and no free side inside the building. Move or raise the collector.', items([u]));
  }
  /* nothing but a duct's own start may be inside a unit, collector or fan box */
  const boxes = p.items.filter((i) => i.type === 'unit' || (i.type === 'fan' && c.N[key(i)]?.root)).map((i) => {
    const h = housing(i), z = i.z ?? c.E.find((e) => e.from.x === i.x && e.from.y === i.y)?.z ?? s.ductElevation;
    const base = i.top && i.z === undefined ? 0 : Math.max(0, z - h.h / 2), m = 0.05;
    return { i, x0: i.x - h.w / 2 + m, x1: i.x + h.w / 2 - m, y0: i.y - h.d / 2 + m, y1: i.y + h.d / 2 - m, z0: base + m, z1: base + h.h - m };
  });
  const inBox = (q: { x: number; y: number }, z: number, half: number) => boxes.find((b) => q.x > b.x0 && q.x < b.x1 && q.y > b.y0 && q.y < b.y1 && z + half > b.z0 && z - half < b.z1);
  const through = new Set<string>(), struck = new Set<Item>();
  for (const e of c.E) {
    const u = heading(e.from, e.end), half = (e.s.h ?? e.s.w) / 24;
    for (let t = e.t0 * e.g; t <= e.len - e.t1 * e.g + 1e-9; t += 0.25) {
      const b = inBox({ x: e.from.x + u.x * t, y: e.from.y + u.y * t }, e.z + ((e.z1 - e.z) * t) / (e.len || 1), half);
      if (b) { through.add(e.duct); struck.add(b.i); break; }
    }
  }
  /* each fitting outline, at the height of the joint it sits at */
  const ends = c.E.flatMap((e) => [{ q: e.from, z: e.z, half: (e.s.h ?? e.s.w) / 24, duct: e.duct }, { q: e.end, z: e.z1, half: (e.s.h ?? e.s.w) / 24, duct: e.duct }]);
  for (const f of c.shapes) {
    if (!f.f || !ends.length) continue;
    const mid = { x: f.p.reduce((a, q) => a + q.x, 0) / f.p.length, y: f.p.reduce((a, q) => a + q.y, 0) / f.p.length };
    const at = ends.reduce((a, b) => (Math.hypot(b.q.x - mid.x, b.q.y - mid.y) < Math.hypot(a.q.x - mid.x, a.q.y - mid.y) ? b : a));
    const b = [mid, ...f.p].map((q) => inBox(q, at.z, at.half * 0.5)).find(Boolean);
    if (b) { through.add(at.duct); struck.add(b.i); }
  }
  if (through.size) say(`A duct or fitting passes through the ${dust ? 'collector' : 'unit'} or fan box. Run it around the box, change its height, or make the box smaller.`, [...ducts([...through].map((duct) => ({ duct }))), ...items([...struck])]);
  if (c.compound.length) say(`${c.compound.length} duct${many(c.compound.length, ' turns', 's turn')} and changes slope at the same joint. No standard elbow does both: lay ${many(c.compound.length, 'it', 'them')} out on site, or put a short level piece between.`, ducts(c.compound.map((duct) => ({ duct }))));
  const badDamper = c.dampers.filter((d) => !d.ok);
  if (badDamper.length) say(`${badDamper.length} fire damper${many(badDamper.length, ' is', 's are')} not on a straight piece of duct. Slide ${many(badDamper.length, 'it', 'them')} off the bend, branch or hose.`, ducts(badDamper));
  const loose = p.items.filter((i) => i.type === 'damper' && !c.dampers.some((d) => d.n.x === i.x && d.n.y === i.y));
  if (loose.length) say(`${loose.length} fire damper${many(loose.length, ' is', 's are')} not on a duct that carries air. Put ${many(loose.length, 'it', 'them')} on a duct.`, items(loose));
  for (const f of p.items.filter((i) => i.type === 'fan' && c.N[key(i)]?.root && !c.N[key(i)]?.loose)) {
    const pull = outs.filter((o) => c.N[key(o)]?.fan && c.N[key(o)]?.hit && routeTo(c, key(o)) === key(f)).reduce((a, o) => a + o.cfm, 0);
    if (Math.abs(pull - f.cfm) > Math.max(10, f.cfm * 0.05)) say(`The grilles on the exhaust fan's duct add up to ${whole(pull)} CFM, but the fan is set to ${whole(f.cfm)} CFM. Set them to match.`, items([f]));
  }
  if (inside.length) say(`A joint, bend or ${dust ? 'machine' : 'outlet'} sits inside the ${dust ? 'collector' : 'unit'} box. Move it outside, or make the box smaller.`, ducts(inside));
  const under = c.E.filter((e) => Math.max(e.z, e.z1) + (e.s.h ?? e.s.w) / 24 <= 0);
  if (under.length && !p.openings.some((o) => o.kind === 'floor')) say('Duct runs under the floor, but there is no hole in the floor for it. Add one with the Door, window, louver, floor hole tool.', ducts(under));
  const short = c.risers.filter((v) => v.tight);
  if (short.length) say(`${short.length} height change${many(short.length, ' is', 's are')} too small for the elbows. Make the difference bigger, or remove it.`, ducts(short));
  for (const room of p.rooms) {
    const a = roomAir(p, c, room);
    if (a.short) say(`${room.name || 'A room'} is short: ${whole(a.supplied)} of ${whole(a.target)} CFM.`, [{ kind: 'room', id: room.id }]);
  }

  const rise = (s.supplyTemp - s.outsideTemp) * 1.8;
  return {
    delivered, exhaust, unit, worst: c.worst, ductLength: c.E.reduce((a, e) => a + e.net, 0) + c.risers.reduce((a, v) => a + v.net, 0) + c.extra.reduce((a, x) => a + x.len, 0), problems: w,
    ok: dust ? `Everything is connected, and the collector covers the ${whole(delivered)} CFM needed.` : `Everything is connected, and makeup ${delivered === exhaust ? 'matches' : 'covers'} exhaust${delivered > exhaust ? ' with ' + whole(delivered - exhaust) + ' CFM to spare' : ''}.`,
    heat: dust ? `The collector has to move ${whole(delivered)} CFM against ${c.worst.toFixed(2)}" w.g. of duct. Add the flex hose, hood, blast gate, filter and cyclone losses from their makers before you choose one.` : rise > 0 && delivered
      ? `Warming ${whole(delivered)} CFM from ${s.outsideTemp} °C to ${s.supplyTemp} °C takes about ${whole(Math.round(heatBtuh(delivered, s.outsideTemp, s.supplyTemp) / 1000) * 1000)} BTU/h of heat into the air.`
      : 'No heating needed at these numbers.',
  };
}

/** The connection set on a fitting on the plan, or the job's usual one. */
export const joinOf = (p: Project, label: string): Join | undefined => p.joins?.[label] ?? p.settings.join;

/**
 * Where to write each fitting's connection on the plan: one spot per fitting in place, at the middle of the pieces drawn
 * for it, with pieces less than 2 ft apart taken as the same fitting. With `all` false, only fittings joined some other
 * way than the job's usual, which is said once instead.
 */
export function joinSpots(p: Project, c: Calc, all = true): { x: number; y: number; text: string; f: string }[] {
  const out: { x: number; y: number; n: number; f: string; text: string }[] = [];
  for (const q of c.shapes) {
    if (!q.f || !c.F[q.f]) continue;
    const text = joinOf(p, q.f);
    if (!text || (!all && text === p.settings.join)) continue;
    const x = q.p.reduce((a, v) => a + v.x, 0) / q.p.length, y = q.p.reduce((a, v) => a + v.y, 0) / q.p.length;
    const near = out.find((o) => o.f === q.f && Math.hypot(o.x / o.n - x, o.y / o.n - y) < 2);
    if (near) { near.x += x; near.y += y; near.n++; } else out.push({ x, y, n: 1, f: q.f, text });
  }
  return out.map((o) => ({ x: o.x / o.n, y: o.y / o.n, text: o.text, f: o.f }));
}

/** The unit or fan a joint's air goes back to, by its key. */
function routeTo(c: Calc, k: string): string | undefined {
  let n = c.N[k];
  for (let i = 0; n?.par && i < 100000; i++) n = n.par;
  return n ? key(n) : undefined;
}
