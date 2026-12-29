import { useMemo, useState } from 'react';
import { calc } from '../core/calc';
import { materials, summarize } from '../core/report';
import { TEST_PIECE } from '../core/safety';
import { GAUGES, LIMITS } from '../core/schema';
import type { Settings } from '../core/types';
import { useStore } from '../state/store';
import { allDxf, jobPdf } from './exports';
import { Field } from './Field';

export function Materials() {
  const project = useStore((s) => s.project)!;
  const { preview, commit } = useStore.getState();
  const c = useMemo(() => calc(project), [project]);
  const rows = materials(project, c), sum = summarize(project, c), s = project.settings;
  const [said, setSaid] = useState('');
  const save = (fn: () => string) => { try { setSaid('Saved ' + fn()); } catch (e) { setSaid((e as Error).message); } };
  const setting = (k: keyof Settings, label: string, step?: number) => (
    <Field label={label} type="number" min={LIMITS[k][0]} max={LIMITS[k][1]} step={step} value={s[k]}
      onPreview={(v) => preview({ ...project, settings: { ...s, [k]: +v } })}
      onCommit={(v) => commit({ ...project, settings: { ...s, [k]: +v } })} />
  );
  return (
    <div className="page low">
      <section>
        <div className="hd">
          <h2>Material list</h2>
          <button onClick={async () => { try { await navigator.clipboard.writeText(rows.map((m) => m.join('\t')).join('\n')); setSaid('Copied'); } catch { setSaid('Copy was blocked'); } }}>Copy list</button>
        </div>
        <table>
          <thead><tr><th>Item</th><th>Amount</th><th>Weight</th></tr></thead>
          <tbody>{rows.length ? rows.map((m, i) => <tr key={i}>{m.map((z, j) => <td key={j}>{z}</td>)}</tr>) : <tr><td colSpan={3}>Draw a duct to start the list.</td></tr>}</tbody>
        </table>
        <div className="acts">
          <button className="go" onClick={() => save(() => jobPdf(project))}>Job drawings (PDF)</button>
          <button onClick={() => save(() => allDxf(project))}>All fitting patterns (DXF)</button>
        </div>
        <p className="mut" role="status">{said || TEST_PIECE}</p>
      </section>
      <section>
        <h2>Sheet metal</h2>
        <div className="two">
          <label className="field">Gauge, galvanized
            <select value={s.gauge} onChange={(e) => commit({ ...project, settings: { ...s, gauge: +e.target.value } })}>{GAUGES.map((g) => <option key={g}>{g}</option>)}</select>
          </label>
          <span />
          {setting('seam', 'Seam allowance per edge, in', 0.125)}
          {setting('end', 'End allowance, in', 0.125)}
        </div>
        <p className="mut">Allowances are added outside the finished size on every pattern, with notched corners. Set both to 0 for butt-welded work.</p>
        <h2>Heat for the makeup air</h2>
        <div className="two">{setting('outsideTemp', 'Coldest outside, °C')}{setting('supplyTemp', 'Air off the unit, °C')}</div>
        <p>{sum.heat}</p>
        <h2>What the numbers assume</h2>
        <p>Duct sizes use the standard friction formula for galvanized steel at sea level, then go up to the next stock size. Pressure covers duct, elbows and tees only. Losses for turns are estimates. Add grilles, filters, louvre and hood from their data sheets.</p>
        <p>Straight duct is measured from the plan with fittings taken off. Drops and risers are added from the heights you set. Weights leave out seams on straight duct, flanges, hangers and waste.</p>
        <p>Patterns are to finished inside size and ignore metal thickness and bend allowance.</p>
      </section>
    </div>
  );
}
