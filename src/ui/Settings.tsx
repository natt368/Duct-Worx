import { DUST_SAFETY } from '../core/safety';
/* Every setting for the job, in one place. The Settings button opens it from any view. */
import { SNAPS } from '../core/edit';
import { THICKNESS } from '../core/fittings';
import { inch } from '../core/format';
import { GAUGES, LIMITS } from '../core/schema';
import { JOIN_GROUPS, type Settings } from '../core/types';
import { useStore } from '../state/store';
import { Field } from './Field';
import { PlanPicture } from './PlanPicture';

export const snapOptions = (now: number) => [...new Set([...SNAPS, now])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n ? (n < 1 ? inch(n).slice(0, -1) : n) + ' in' : 'Off'}</option>);

export const SHAPES = [['rect', 'Rectangular'], ['round', 'Round']] as const;

export function JobSettings() {
  const project = useStore((s) => s.project)!;
  const { preview, commit } = useStore.getState();
  const s = project.settings;
  const set = (change: Partial<Settings>) => commit({ ...project, settings: { ...s, ...change } });
  type Num = { [K in keyof Settings]-?: Settings[K] extends number ? K : never }[keyof Settings];
  const setting = (k: Num, label: string, step?: number, disabled = false) => (
    <Field label={label} type="number" min={LIMITS[k][0]} max={LIMITS[k][1]} step={step} value={s[k]} disabled={disabled}
      onPreview={(v) => preview({ ...project, settings: { ...s, [k]: +v } })} onCommit={(v) => set({ [k]: +v })} />
  );
  return (
    <>
      <label className="field">Lengths
        <select value={s.units ?? ''} onChange={(e) => set({ units: (e.target.value || undefined) as 'ft' | undefined })}>
          <option value="">All in inches (150")</option>
          <option value="ft">Feet and inches (12' 6")</option>
        </select>
      </label>
      <Field label="Customer or site" value={project.customer} onCommit={(v) => commit({ ...project, customer: v })} />
      <section>
        <h3>Building</h3>
        <div className="two">{setting('length', 'Length, ft')}{setting('width', 'Width, ft')}{setting('wallHeight', 'Wall height, ft')}</div>
      </section>
      {s.system === 'dust' && (
        <section>
          <h3>Dust collection</h3>
          <div className="two">
            {([['running', 'Machines running at once', 1, 1, 50], ['minBranch', 'Slowest air in branches, ft/min', 4000, 1000, 8000], ['minMain', 'Slowest air in mains, ft/min', 3500, 1000, 8000]] as const).map(([k, label, def, min, max]) => (
              <Field key={k} label={label} type="number" min={min} max={max} step={k === 'running' ? 1 : 100} value={s[k] ?? def}
                check={(v) => (+v >= min && +v <= max && (k !== 'running' || Number.isInteger(+v)) ? null : `${k === 'running' ? 'A whole number' : 'A number'} from ${min} to ${max}`)}
                onCommit={(v) => set({ [k]: +v })} />
            ))}
            {setting('ductElevation', 'Duct height to centre, ft')}
            {setting('maxVelocity', 'Fastest air, ft/min', 50)}
          </div>
          <p className="mut">Keep a blast gate shut on every machine that is off. Duct is round, sized so the air stays fast enough to carry chips. {DUST_SAFETY}</p>
        </section>
      )}
      {s.system !== 'dust' && <section>
        <h3>Duct sizing</h3>
        <div className="two">
          <label className="field">Duct shape
            <select value={s.shape} onChange={(e) => set({ shape: e.target.value as Settings['shape'] })}>{SHAPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          </label>
          {setting('maxDuctHeight', 'Tallest duct, in', undefined, s.shape === 'round')}
          {setting('ductElevation', 'Duct height to centre, ft')}
          {setting('maxVelocity', 'Fastest air, ft/min', 50)}
          {setting('friction', 'Friction, in. w.g. per 100 ft', 0.01)}
        </div>
        <p className="mut">Friction is the pressure lost in 100 ft of duct, in inches of water (w.g.). A lower number gives bigger, quieter duct.{s.shape === 'round' && ' Tallest duct is for rectangular duct only.'}</p>
      </section>}
      <section>
        <h3>Branches off round duct</h3>
        <label className="field">Branch fitting
          <select value={s.branch ?? 'tee'} onChange={(e) => set({ branch: e.target.value as 'tee' | 'wye' })}>
            <option value="tee">Straight 90° tap</option>
            <option value="wye">45° Y with a 45° elbow</option>
          </select>
        </label>
      </section>
      <section>
        <h3>Sheet metal</h3>
        <label className="field">Usual connection, fitting to duct
          <select value={s.join ?? ''} onChange={(e) => set({ join: (e.target.value || undefined) as Settings['join'] })}>
            <option value="">Not set</option>
            {Object.entries(JOIN_GROUPS).map(([group, list]) => <optgroup key={group} label={group}>{list.map((j) => <option key={j}>{j}</option>)}</optgroup>)}
          </select>
        </label>
        <p className="mut">Shown on drawings and the materials list. It does not change cut sizes: set the end allowance to suit. A single fitting can differ, on the Fittings screen.</p>
        <div className="two">
          <label className="field">Gauge, galvanized
            <select value={s.gauge} onChange={(e) => set({ gauge: +e.target.value })}>{GAUGES.map((g) => <option key={g}>{g}</option>)}</select>
          </label>
          {setting('seam', 'Seam, each edge, in', 0.125)}
          {setting('end', 'End allowance, in', 0.125)}
        </div>
        <p className="mut">Seams and ends are added outside the finished size on every pattern, with notched corners. Set both to 0 for butt-welded work.</p>
        <label className="field">Straight duct comes in
          <select value={s.joint ?? 10} onChange={(e) => set({ joint: +e.target.value })}>{[4, 5, 8, 10, 12, 20].map((n) => <option key={n} value={n}>{n} ft lengths</option>)}</select>
        </label>
        <label className="field">Sheet size for layouts
          <select value={s.sheet} onChange={(e) => set({ sheet: +e.target.value })}><option value={96}>4 × 8 ft</option><option value={120}>4 × 10 ft</option></select>
        </label>
        <label className="check"><input type="checkbox" checked={s.bendOn} onChange={(e) => set({ bendOn: e.target.checked })} />Allow for metal thickness and bends</label>
        {s.bendOn && (
          <>
            <div className="two">{setting('kFactor', 'K-factor', 0.01)}{setting('bendRadius', 'Inside bend radius, in', 0.01)}</div>
            <p className="mut">{s.gauge} ga is {THICKNESS[s.gauge]}" thick. K-factor is where the metal neither stretches nor shrinks in a bend, as a share of thickness. Check it against a test bend on your brake.</p>
          </>
        )}
      </section>
      {s.system !== 'dust' && <section>
        <h3>Makeup air heating</h3>
        <div className="two">{setting('outsideTemp', 'Coldest outside, °C')}{setting('supplyTemp', 'Air off the unit, °C')}</div>
      </section>}
      <PlanPicture />
      <section>
        <h3>Drawing</h3>
        <div className="two">
          <label className="field">Snap to
            <select value={s.snap} onChange={(e) => set({ snap: +e.target.value })}>
              {snapOptions(s.snap)}
            </select>
          </label>
        </div>
      </section>
      <section>
        <h3>Earlier versions</h3>
        <p><a className="button" href={`#/p/${project.id}/backups`}>See backups</a></p>
      </section>
    </>
  );
}
