/* Every setting for the job, in one place. The Settings button opens it from any view. */
import { GAUGES, LIMITS } from '../core/schema';
import type { Settings } from '../core/types';
import { useStore } from '../state/store';
import { Field } from './Field';

export const SHAPES = [['rect', 'Rectangular'], ['round', 'Round']] as const;

export function JobSettings() {
  const project = useStore((s) => s.project)!;
  const { preview, commit } = useStore.getState();
  const s = project.settings;
  const set = (change: Partial<Settings>) => commit({ ...project, settings: { ...s, ...change } });
  const setting = (k: keyof Settings, label: string, step?: number, disabled = false) => (
    <Field label={label} type="number" min={LIMITS[k][0]} max={LIMITS[k][1]} step={step} value={s[k]} disabled={disabled}
      onPreview={(v) => preview({ ...project, settings: { ...s, [k]: +v } })} onCommit={(v) => set({ [k]: +v })} />
  );
  return (
    <>
      <Field label="Customer or site" value={project.customer} onCommit={(v) => commit({ ...project, customer: v })} />
      <section>
        <h3>Building</h3>
        <div className="two">{setting('length', 'Length, ft')}{setting('width', 'Width, ft')}{setting('wallHeight', 'Wall height, ft')}</div>
      </section>
      <section>
        <h3>Duct sizing</h3>
        <div className="two">
          <label className="field">Duct shape
            <select value={s.shape} onChange={(e) => set({ shape: e.target.value as Settings['shape'] })}>{SHAPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
          </label>
          {setting('maxDuctHeight', 'Tallest duct, in', undefined, s.shape === 'round')}
          {setting('ductElevation', 'Height to centre, ft')}
          {setting('maxVelocity', 'Fastest air, ft/min', 50)}
          {setting('friction', 'Friction, in. w.g.', 0.01)}
        </div>
        <p className="mut">Friction is the pressure lost in 100 ft of duct, in inches of water (w.g.). A lower number gives bigger, quieter duct.{s.shape === 'round' && ' Tallest duct is for rectangular duct only.'}</p>
      </section>
      <section>
        <h3>Sheet metal</h3>
        <div className="two">
          <label className="field">Gauge, galvanized
            <select value={s.gauge} onChange={(e) => set({ gauge: +e.target.value })}>{GAUGES.map((g) => <option key={g}>{g}</option>)}</select>
          </label>
          {setting('seam', 'Seam, each edge, in', 0.125)}
          {setting('end', 'End allowance, in', 0.125)}
        </div>
        <p className="mut">Seams and ends are added outside the finished size on every pattern, with notched corners. Set both to 0 for butt-welded work.</p>
      </section>
      <section>
        <h3>Makeup air heating</h3>
        <div className="two">{setting('outsideTemp', 'Coldest outside, °C')}{setting('supplyTemp', 'Air off the unit, °C')}</div>
      </section>
      <section>
        <h3>Drawing</h3>
        <div className="two">
          <label className="field">Snap to
            <select value={s.snap} onChange={(e) => set({ snap: +e.target.value })}>
              {[...new Set([0, 1, 3, 6, 12, 24, s.snap])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n ? n + ' in' : 'Off'}</option>)}
            </select>
          </label>
        </div>
      </section>
    </>
  );
}
