import { useMemo, useRef, useState } from 'react';
import { calcOf } from './calcOf';
import { flat, iso } from '../core/draw';
import { TY, make, std, type Fitting } from '../core/fittings';
import { inch } from '../core/format';
import { TEST_PIECE } from '../core/safety';
import { JOIN_GROUPS, WEIGHT_PER_FT2, newId, type ExtraFitting, type Join, type Params } from '../core/types';
import { useStore, type Draft } from '../state/store';
import { withJoin } from '../core/report';
import { fittingDxf, fittingPdf } from './exports';
import { Field } from './Field';
import { SheetMetalNote } from './Materials';
import { Ops } from './Ops';
import { useSize } from './useSize';

export function Fittings({ onSettings }: { onSettings: () => void }) {
  const project = useStore((s) => s.project)!;
  const { current, draft } = useStore();
  const { preview, commit } = useStore.getState();
  const c = useMemo(() => calcOf(project), [project]);
  const [said, setSaid] = useState('');
  const [wide] = useState(() => innerWidth > 900);
  const [angle, setAngle] = useState({ yaw: -0.6, pit: 0.5 });
  const spin = useRef<{ x: number; y: number; yaw: number; pit: number } | null>(null);
  const [box3, s3] = useSize<HTMLDivElement>();
  const [box2, s2] = useSize<HTMLDivElement>();

  let cur = current;
  const extra = cur?.src === 'extra' ? project.extraFittings.find((q) => q.id === (cur as { id: string }).id) : undefined;
  const planned = cur?.src === 'plan' ? c.F[cur.label] : undefined;
  if (!cur) { const first = Object.keys(c.F)[0]; cur = first ? { src: 'plan', label: first } : { src: 'new' }; }
  const plan = cur.src === 'plan' ? (planned ?? c.F[cur.label]) : undefined;
  const q: Draft = plan ? { type: plan.type, name: plan.label, qty: plan.qty, par: plan.par } : (extra ?? draft);
  const src = plan ? 'plan' : extra ? 'extra' : 'new';
  const title = plan ? plan.label : q.name || TY[q.type].n;

  let built: Fitting | null = null, error = '';
  try { built = make(q.type, q.par, project.settings); } catch (e) { error = (e as Error).message; }

  const withExtra = (change: Partial<ExtraFitting>) => ({ ...project, extraFittings: project.extraFittings.map((x) => (x.id === extra!.id ? { ...x, ...change } : x)) });
  const withOverride = (k: string, v: number) => ({ ...project, fittingOverrides: { ...project.fittingOverrides, [plan!.label]: { ...project.fittingOverrides[plan!.label], [k]: v } } });
  const change = (part: Partial<Draft>, keep: boolean) => {
    if (src === 'extra') (keep ? commit : preview)(withExtra(part));
    else useStore.setState({ draft: { ...draft, ...part } });
  };
  const setPar = (k: string, v: number, keep: boolean) => {
    if (src === 'plan') (keep ? commit : preview)(withOverride(k, v));
    else change({ par: { ...q.par, [k]: v } as Params }, keep);
  };
  const save = (fn: () => string) => { try { setSaid('Saved ' + fn()); } catch (e) { setSaid((e as Error).message); } };
  const select = (next: typeof current) => { setSaid(''); useStore.setState({ current: next }); };
  const own = src === 'extra' ? extra!.join : src === 'plan' ? project.joins?.[title] : undefined;
  const join = src === 'new' ? undefined : own ?? project.settings.join;
  if (built && join) built = { ...built, K: [...built.K, ['Connection', join]], M: withJoin(built.M, join) };
  const noted = (src === 'extra' ? extra!.note : src === 'plan' ? project.notes?.[title] : undefined)?.trim();
  if (built && noted) built = { ...built, K: [...built.K, ['Note', noted]] };
  const drawn = built && { type: q.type, label: title, qty: q.qty, par: q.par, b: built };

  const row = (rows: [string, string][]) => rows.map(([a, b], i) => <tr key={i}><td>{a}</td><td>{b}</td></tr>);
  const h = Math.max(280, Math.min(520, s2.w * 0.7));
  return (
    <div className="page"><div className="fit">
      <nav className="side" aria-label="Fittings in this job">
        <h3>Fittings on the plan</h3>
        <div className="list">
          {Object.values(c.F).map((f) => (
            <button key={f.label} aria-pressed={src === 'plan' && plan!.label === f.label} onClick={() => select({ src: 'plan', label: f.label })}><span>{f.label}</span><span>×{f.qty}</span></button>
          ))}
          {!Object.keys(c.F).length && <p className="mut">None yet. Elbows, transitions and branches show up here as you draw ducts.</p>}
        </div>
        <h3>Extra fittings for this job</h3>
        <div className="list">
          {project.extraFittings.map((f, i) => (
            <button key={f.id} aria-pressed={src === 'extra' && extra!.id === f.id} onClick={() => select({ src: 'extra', id: f.id })}><span>{f.name || TY[f.type].n + ' ' + (i + 1)}</span><span>×{f.qty}</span></button>
          ))}
          {!project.extraFittings.length && <p className="mut">None yet. Draw a new fitting below, then press Add to job.</p>}
        </div>
        <details open={wide}>
          <summary>Draw a new fitting</summary>
          <div className="types">
            {Object.keys(TY).map((t) => (
              <button key={t} aria-pressed={src === 'new' && q.type === t} onClick={() => { useStore.setState({ draft: { type: t, name: '', qty: 1, par: std(t, {}) } }); select({ src: 'new' }); }}>{TY[t].n}</button>
            ))}
          </div>
        </details>
      </nav>
      <div>
        <h2>{title}</h2>
        <p className="mut">{src === 'plan' ? `${q.qty} on the plan. The sizes come from the plan; the rest is yours to set.` : src === 'extra' ? `${q.qty} for this job.` : 'New fitting, not in the job yet.'}</p>
        <div className="acts">
          {src === 'new' && <button className="go" disabled={!built} onClick={() => { const id = newId(); commit({ ...project, extraFittings: [...project.extraFittings, { id, ...structuredClone(draft) }] }); select({ src: 'extra', id }); }}>Add to job</button>}
          {src === 'extra' && <button onClick={() => { commit({ ...project, extraFittings: project.extraFittings.filter((x) => x.id !== extra!.id) }); select({ src: 'new' }); }}>Remove from job</button>}
          {src === 'new' && <button disabled={!built} onClick={() => { const id = newId(); commit({ ...project, extraFittings: [...project.extraFittings, { id, ...structuredClone(draft) }] }); useStore.setState({ tool: 'fit', placeFit: id, sel: null, mode: '2d' }); location.hash = `#/p/${project.id}`; }}>Add to job and put it on the plan</button>}
          {src === 'extra' && <button onClick={() => { useStore.setState({ tool: 'fit', placeFit: extra!.id, sel: null, mode: '2d' }); location.hash = `#/p/${project.id}`; }}>{extra!.at ? 'Move it on the plan' : 'Put it on the plan'}</button>}
          {src === 'plan' && (
            <>
              <button onClick={() => { const o = { ...project.fittingOverrides }; delete o[plan!.label]; commit({ ...project, fittingOverrides: o }); }}>Reset to standard</button>
              <button onClick={() => { useStore.setState({ draft: { type: q.type, name: '', qty: 1, par: { ...q.par } } }); select({ src: 'new' }); }}>Copy and change sizes</button>
            </>
          )}
        </div>
        <div className="flds" key={src + q.type + (plan?.label ?? extra?.id ?? '')}>
          {TY[q.type].f.map(([k, label, def, fromPlan]) => (
            <Field key={k} label={label + (/Angle|Pieces|Bends/.test(label) ? '' : ', in')} type="number" value={q.par[k] ?? def} disabled={src === 'plan' && !!fromPlan}
              onPreview={(v) => setPar(k, +v, false)} onCommit={(v) => setPar(k, +v, true)} />
          ))}
          {src !== 'plan' && (
            <>
              <Field label="Name" value={q.name} placeholder="Optional" onPreview={(v) => change({ name: v }, false)} onCommit={(v) => change({ name: v }, true)} />
              <Field label="How many" type="number" min={1} max={999} step={1} value={q.qty} check={(v) => (Number.isInteger(+v) ? null : 'Whole number')}
                onPreview={(v) => change({ qty: +v }, false)} onCommit={(v) => change({ qty: +v }, true)} />
            </>
          )}
        </div>
        {src !== 'new' && (
          <label className="field">Connection to the duct
            <select value={own ?? ''} onChange={(e) => {
              const v = (e.target.value || undefined) as Join | undefined;
              if (src === 'extra') return commit(withExtra({ join: v }));
              const joins = { ...project.joins };
              if (v) joins[title] = v; else delete joins[title];
              commit({ ...project, joins });
            }}>
              <option value="">{project.settings.join ? `Job usual: ${project.settings.join}` : 'Not set'}</option>
              {Object.entries(JOIN_GROUPS).map(([group, list]) => <optgroup key={group} label={group}>{list.map((j) => <option key={j}>{j}</option>)}</optgroup>)}
            </select>
          </label>
        )}
        {src !== 'new' && <NoteBox key={(extra?.id ?? title) + '|' + (src === 'extra' ? extra!.note ?? '' : project.notes?.[title] ?? '')}
          note={src === 'extra' ? extra!.note ?? '' : project.notes?.[title] ?? ''}
          onKeep={(v) => {
            const t = v.trim() ? v : undefined;
            if (src === 'extra') return commit(withExtra({ note: t }));
            const notes = { ...project.notes };
            if (t) notes[title] = t; else delete notes[title];
            commit({ ...project, notes });
          }} />}
        {(() => {
          const lost = [...new Set([...Object.keys(project.fittingOverrides), ...Object.keys(project.notes ?? {}), ...Object.keys(project.joins ?? {})])].filter((k) => !c.F[k]);
          if (!lost.length) return null;
          const keep = <V,>(o: Record<string, V> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => c.F[k]));
          return (
            <div className="bad">
              <p>These fittings changed size, so what you set on them is no longer used:</p>
              <ul>{lost.map((k) => <li key={k}>{k}{project.notes?.[k] ? ` (note: ${project.notes[k]})` : ''}{project.joins?.[k] ? ` (connection: ${project.joins[k]})` : ''}</li>)}</ul>
              <p><button onClick={() => commit({ ...project, fittingOverrides: keep(project.fittingOverrides), notes: keep(project.notes), joins: keep(project.joins) })}>Forget them</button></p>
            </div>
          );
        })()}
        <div className="acts">
            <button disabled={!drawn} onClick={() => save(() => fittingDxf(drawn!))}>Cut file (DXF)</button>
            <button disabled={!drawn} onClick={() => save(() => fittingPdf(project, drawn!))}>Shop drawing (PDF)</button>
            <span className="mut" role="status">{said || TEST_PIECE}</span>
        </div>
        <SheetMetalNote onSettings={onSettings} />
        {error && <p className="bad" role="alert">{error}</p>}
        <div className="views">
          <div ref={box3}>
            <svg role="img" aria-label="3D view of the fitting" width="100%" height={h} viewBox={`0 0 ${s3.w || 1} ${h}`} className="turn"
              onPointerDown={(e) => { spin.current = { x: e.clientX, y: e.clientY, ...angle }; e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { const s = spin.current; if (s) setAngle({ yaw: s.yaw + (e.clientX - s.x) * 0.01, pit: Math.max(-1.5, Math.min(1.5, s.pit + (e.clientY - s.y) * 0.01)) }); }}
              onPointerUp={() => (spin.current = null)} onPointerCancel={() => (spin.current = null)}>
              {built && s3.w > 0 && <Ops ops={iso(built, s3.w, h, 13, angle.yaw, angle.pit)} />}
            </svg>
          </div>
          <div ref={box2}>
            <svg role="img" aria-label="Flat patterns" width="100%" height={h} viewBox={`0 0 ${s2.w || 1} ${h}`}>
              {built && s2.w > 0 && <Ops ops={flat(built, s2.w, h, 14.2)} />}
            </svg>
          </div>
        </div>
        <p className="mut">Drag the 3D view to turn it. In the patterns, the solid line is the cut, the thin line is the finished size and the dashed lines are bends.</p>
        {built && (
          <div className="key">
            <section>
              <h3>Key measurements</h3>
              <table><tbody>{row([...built.K,
                ...built.P.filter((p) => !p.hole).map((p): [string, string] => [`${p.name}, blank`, `${inch(p.w)} × ${inch(p.h)} (cut ${p.qty})`]),
                ['Sheet metal', `${(built.area / 144).toFixed(1)} ft², ${((built.area / 144) * WEIGHT_PER_FT2[project.settings.gauge]).toFixed(1)} lb each`]])}</tbody></table>
            </section>
            {built.S && <section><h3>{built.S[0]}</h3><table><tbody>{row(built.S[1])}</tbody></table></section>}
          </div>
        )}
      </div>
    </div></div>
  );
}

/** Notes on a fitting. Saved when you leave the box, and only if they changed; they change no size, so nothing is worked out again while typing. */
function NoteBox({ note, onKeep }: { note: string; onKeep: (v: string) => void }) {
  const [text, setText] = useState(note);
  return (
    <label className="field">Notes on this fitting
      <textarea rows={3} value={text} placeholder="Shown on the material list, the shop drawing and the spreadsheet" maxLength={2000}
        onChange={(e) => setText(e.target.value)} onBlur={() => { if (text.trim() !== note.trim()) onKeep(text); }} />
    </label>
  );
}
