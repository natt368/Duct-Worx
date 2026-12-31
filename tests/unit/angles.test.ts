import { describe, expect, it } from 'vitest';
import { calc, onDuct } from '../../src/core/calc';
import { addDucts, move, newRun, straighten } from '../../src/core/edit';
import { jobFittings, materials, summarize } from '../../src/core/report';
import { newProject, readProject, writeProject } from '../../src/core/schema';
import { solids } from '../../src/core/solid';
import { DUST, type Item, type Project } from '../../src/core/types';

const blank = (dust = false): Project => newProject('Angles', dust ? DUST : { length: 80, width: 60, shape: 'round' });
const unit = (x: number, y: number, cfm = 2000): Item => ({ id: 'u', type: 'unit', x, y, cfm, name: '' });
const out = (id: string, x: number, y: number, cfm = 400, open?: string): Item => ({ id, type: 'out', x, y, cfm, name: '', ...(open && { open }) });
const run = (p: Project, a: [number, number], b: [number, number]) => addDucts(p, newRun(p, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }));
const whole = (p: Project) => { for (const q of solids(p, calc(p))) expect(q.positions.every(Number.isFinite)).toBe(true); };

describe('duct at any angle', () => {
  it('measures a slanted run by its true length and keeps it in the file', () => {
    let p = blank();
    p.items.push(unit(10, 10, 400), out('a', 40, 50));
    p = run(p, [10, 10], [40, 50]);
    expect(p.ducts).toHaveLength(1);
    expect(calc(p).E[0].len).toBeCloseTo(50, 6);
    expect(readProject(writeProject(p)).ducts).toEqual(p.ducts);
    expect(summarize(p, calc(p)).problems.filter((q) => !q.text.includes('exhaust'))).toEqual([]);
  });

  it('puts an elbow of the right angle where the duct turns', () => {
    let p = blank();
    p.items.push(unit(10, 10), out('a', 50, 30));
    p = run(run(p, [10, 10], [30, 10]), [30, 10], [50, 30]);
    const q = jobFittings(p).find((f) => f.type === 'relb')!;
    expect(q.label).toMatch(/^45° round elbow/);
    expect(q.par.a).toBe(45);
    const c = calc(p), setback = (q.par.R / 12) * Math.tan(Math.PI / 8);
    expect(c.E.reduce((s, e) => s + e.net, 0)).toBeCloseTo(20 + Math.hypot(20, 20) - 2 * setback - 2.5, 2); // 2.5 ft is the unit connection
    whole(p);
  });

  it('snaps a nearly-45 drag to exactly 45', () => {
    const to = straighten(blank(), { x: 10, y: 10 }, { x: 30, y: 30.25 }, 0.5);
    expect(to.x - 10).toBeCloseTo(to.y - 10, 6);
  });

  it('branches off a dust main with the Y alone, no extra elbow', () => {
    let p = blank(true);
    p.items.push(unit(5, 20, 1200), out('far', 45, 20, 400, '4'), out('b', 25, 30, 400, '4'));
    p = run(p, [5, 20], [45, 20]);
    p = run(p, [20, 20], [25, 30]);
    const d = p.ducts[1];
    expect([d.x1, d.y1, d.x2, d.y2]).toEqual([15, 20, 25, 30]);
    const names = materials(p, calc(p)).map((r) => r[0]).join('\n');
    expect(names).toMatch(/Y branch/);
    expect(names).not.toMatch(/elbow/i);
    expect(summarize(p, calc(p)).problems).toEqual([]);
    whole(p);
  });

  it('does the same when drawn from the machine, on a slanted main', () => {
    let p = blank(true);
    p.items.push(unit(5, 5, 1200), out('far', 45, 45, 400, '4'), out('b', 20, 30, 400, '4'));
    p = run(p, [5, 5], [45, 45]);
    p = run(p, [20, 30], [25, 25]);
    const d = p.ducts[1];
    expect(onDuct({ x: d.x1, y: d.y1 }, p.ducts[0])).toBe(true);
    const c = calc(p);
    expect(c.loop).toBe(false);
    expect(jobFittings(p).some((f) => f.type === 'wye' && Math.abs(f.par.a - 45) <= 1)).toBe(true);
    expect(jobFittings(p).some((f) => f.type === 'relb')).toBe(false);
    whole(p);
  });

  it('uses an angled saddle for a straight-tap job', () => {
    let p = blank();
    p.items.push(unit(5, 20), out('far', 60, 20, 800), out('b', 40, 40, 500));
    p = run(run(p, [5, 20], [60, 20]), [20, 20], [40, 40]);
    const q = jobFittings(p).find((f) => f.type === 'tap')!;
    expect(q.label).toMatch(/^45° round branch/);
    expect(q.b).toBeTruthy();
    whole(p);
  });
});

describe('angled duct mistakes that would cost money', () => {
  const wye = (angle: number) => {
    const p = blank(true);
    p.items = [unit(5, 20, 1200), out('far', 65, 20, 400, '4')];
    const r = (angle * Math.PI) / 180;
    p.ducts = [{ id: 'm', x1: 5, y1: 20, x2: 65, y2: 20 }, { id: 'br', x1: 20, y1: 20, x2: 20 + 12 * Math.cos(r), y2: 20 + 12 * Math.sin(r) }];
    p.items.push(out('b', p.ducts[1].x2, p.ducts[1].y2, 400, '4'));
    return p;
  };

  it('counts every inch of main around a Y, however long its branch side', () => {
    for (const angle of [45, 90])
      for (const L of [6, 30]) {
        const p = wye(angle), label = jobFittings(p).find((f) => f.type === 'wye')!.label;
        p.fittingOverrides[label] = { L };
        const c = calc(p), main = c.E.filter((e) => e.duct === 'm');
        const body = c.F[label].par.M / 12, reducers = main.reduce((s, e) => s + e.tr.reduce((q, t) => q + (t.f === label ? 0 : t.L), 0), 0);
        expect(main.reduce((s, e) => s + e.net, 0) + c.extra.reduce((s, x) => s + x.len, 0) + body + reducers + 2.5).toBeCloseTo(60, 1);
      }
  });

  it('gives no pattern for a tap too flat to make', () => {
    const p = wye(20);
    p.settings.branch = 'tee';
    const q = jobFittings(p).find((f) => f.type === 'tap')!;
    expect(q.par.a).toBe(20);
    expect(q.b).toBeUndefined();
    expect(summarize(p, calc(p)).problems.map((x) => x.text).join()).toMatch(/cannot be drawn/);
  });

  it('names Ys of different angles apart, and ignores a kink too small to form', () => {
    const p = wye(50);
    expect(jobFittings(p).find((f) => f.type === 'wye')!.label).toMatch(/^50° Y branch/);
    const q = blank();
    q.items = [unit(10, 10, 400), out('a', 50, 11)];
    q.ducts = [{ id: '1', x1: 10, y1: 10, x2: 30, y2: 10 }, { id: '2', x1: 30, y1: 10, x2: 50, y2: 11 }];
    expect(jobFittings(q).some((f) => f.type === 'relb')).toBe(false);
  });

  it('does not call two parallel 45° branches a clash', () => {
    const p = wye(45);
    p.items.push(out('c', 30 + 12 * Math.SQRT1_2, 20 + 12 * Math.SQRT1_2, 400, '4'));
    p.ducts.push({ id: 'br2', x1: 30, y1: 20, x2: 30 + 12 * Math.SQRT1_2, y2: 20 + 12 * Math.SQRT1_2 });
    expect(summarize(p, calc(p)).problems.map((x) => x.text).join()).not.toMatch(/run into/);
  });

  it('keeps branches on a slanted main when its end or a branch is moved', () => {
    let p = blank();
    p.items = [unit(5, 5), out('far', 45, 25), out('b', 25, 30)];
    p.ducts = [{ id: 'm', x1: 5, y1: 5, x2: 45, y2: 25 }, { id: 'br', x1: 25, y1: 15, x2: 25, y2: 30 }];
    for (const [ref, dx, dy] of [[{ kind: 'item', id: 'far' }, 0, 10], [{ kind: 'duct', id: 'br' }, 4, 0]] as const) {
      const next = move(p, ref, dx, dy, 0.5);
      expect(calc(next).E.every((e) => e.used)).toBe(true);
    }
  });

  it('attaches on the machine’s side when the collector is partway along the main', () => {
    const p = blank(true);
    p.items = [unit(60, 20, 1200), out('l', 5, 20, 400, '4'), out('r', 75, 20, 400, '4'), out('b', 70, 30, 400, '4'), out('n', 72, 25, 400, '4')];
    p.ducts = [{ id: 'm', x1: 5, y1: 20, x2: 75, y2: 20 }];
    const [s] = newRun(p, { x: 68, y: 20 }, { x: 72, y: 25 });
    expect(s).toEqual({ x1: 67, y1: 20, x2: 72, y2: 25 });
    /* the 45° point would be the collector itself, so it is left as drawn */
    expect(newRun(p, { x: 62, y: 20 }, { x: 70, y: 30 })[0]).toEqual({ x1: 62, y1: 20, x2: 70, y2: 30 });
  });
});

describe('second review', () => {
  const job = () => {
    const p = blank(true);
    p.items = [unit(5, 20, 1200), out('far', 45, 20, 400, '4'), out('b', 25, 30, 400, '4')];
    p.ducts = [{ id: 'm', x1: 5, y1: 20, x2: 45, y2: 20 }, { id: 'br', x1: 15, y1: 20, x2: 25, y2: 30 }];
    return p;
  };
  it('keeps a branch at 45° when the main or the machine is moved', () => {
    for (const [ref, dx, dy] of [[{ kind: 'duct', id: 'm' }, 0, 3], [{ kind: 'item', id: 'b' }, 4, 0]] as const) {
      const next = move(job(), ref, dx, dy, 0.25), br = next.ducts.find((d) => d.id === 'br')!;
      expect(br.x2 - br.x1).toBeCloseTo(br.y2 - br.y1, 2);
      expect(calc(next).E.every((e) => e.used)).toBe(true);
    }
  });
  it('does not count a joint for every short piece', () => {
    const p = job(), c = calc(p);
    c.E.length = 0;
    c.extra.push(...[1, 2, 3].map(() => ({ s: c.extra[0]?.s ?? { t: '4"', r: true as const, w: 4, de: 4, area: 0.087 }, len: 0.1, duct: 'm' })));
    expect(materials(p, c).map((r) => r[1]).join()).toContain('(1 × 10 ft joints)');
  });
  it('treats a slightly kinked main as the main, and says so', () => {
    const p = job();
    p.items[1] = out('far', 45, 23, 400, '4');
    p.ducts = [{ id: 'm', x1: 5, y1: 20, x2: 15, y2: 20 }, { id: 'm2', x1: 15, y1: 20, x2: 45, y2: 23 }, { id: 'br', x1: 15, y1: 20, x2: 25, y2: 30 }];
    expect(summarize(p, calc(p)).problems.map((x) => x.text).join()).toMatch(/bends a little/);
    expect(jobFittings(p).some((f) => f.type === 'tap' || f.type === 'rcap')).toBe(false);
  });
});
