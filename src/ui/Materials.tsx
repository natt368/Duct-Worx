import { DUST_SAFETY } from '../core/safety';
import { useMemo, useState } from 'react';
import { calc } from '../core/calc';
import { metalSheet } from '../core/draw';
import { nest } from '../core/nest';
import { jobFittings, materials, summarize } from '../core/report';
import { inch } from '../core/format';
import { useStore } from '../state/store';
import { Ops } from './Ops';

/** The metal settings in use, with the way to change them. */
export function SheetMetalNote({ onSettings }: { onSettings: () => void }) {
  const s = useStore((st) => st.project)!.settings;
  return <p>{s.gauge} ga galvanized. Seams {inch(s.seam)} each edge, ends {inch(s.end)}. <button className="link" onClick={onSettings}>Change in Settings</button></p>;
}

export function Materials({ onSettings }: { onSettings: () => void }) {
  const project = useStore((s) => s.project)!;
  const c = useMemo(() => calc(project), [project]);
  const rows = materials(project, c), sum = summarize(project, c);
  const layout = useMemo(() => nest(jobFittings(project, c), project.settings.sheet), [project, c]);
  const [said, setSaid] = useState('');
  return (
    <div className="page"><div className="low">
      <section>
        <div className="hd">
          <h2>Material list</h2>
          <button onClick={async () => { try { await navigator.clipboard.writeText(rows.map((m) => m.join('\t')).join('\n')); setSaid('Copied'); } catch { setSaid('Copy was blocked'); } }}>Copy list</button>
        </div>
        <table>
          <thead><tr><th>Item</th><th>Amount</th><th>Weight</th></tr></thead>
          <tbody>{rows.length ? rows.map((m, i) => <tr key={i}>{m.map((z, j) => <td key={j}>{z}</td>)}</tr>) : <tr><td colSpan={3}>Draw a duct to start the list.</td></tr>}</tbody>
        </table>
        <p className="mut" role="status">{said || 'Use Export, at the top, for the drawings, patterns and a spreadsheet (CSV).'}</p>
        <h2 className="next">Sheets for the fittings</h2>
        {layout.sheets.length ? (
          <>
            <p>{layout.sheets.length} sheet{layout.sheets.length > 1 ? 's' : ''} of 4 × {layout.length / 12} ft, about {Math.round(layout.waste * 100)}% waste. <button className="link" onClick={onSettings}>Change the sheet size in Settings</button></p>
            {layout.tooBig.map((t) => <p key={t} className="bad">Too big for a sheet: {t}</p>)}
            <div className="sheets">
              {layout.sheets.map((_, i) => (
                <svg key={i} viewBox="20 24 752 520" role="img" aria-label={`Sheet ${i + 1}`}><Ops ops={metalSheet(layout, i, project.settings.gauge).slice(0, -1)} /></svg>
              ))}
            </div>
            <p className="mut">Each piece is placed by the rectangle round it, so a skilled hand can often fit more. Straight duct joints are not included.</p>
          </>
        ) : <p className="mut">Sheets are worked out once there are fittings.</p>}
      </section>
      <section>
        <h2>Sheet metal</h2>
        <SheetMetalNote onSettings={onSettings} />
        <h2>{project.settings.system === 'dust' ? 'Choosing the collector' : 'Heat for the makeup air'}</h2>
        <p>{sum.heat}</p>
        <h2>What the numbers assume</h2>
        <p>{project.settings.system === 'dust' ? `Duct is the largest stock round that keeps chips moving, sized for the biggest machines running at once. A branch to one machine matches its port. ${DUST_SAFETY}` : 'Duct sizes use the standard friction formula for galvanized steel at sea level, then go up to the next stock size.'} Pressure covers duct, elbows and branches only. Losses for turns are estimates. Add grilles, filters, louvre and hood from their data sheets.</p>
        <p>Straight duct is measured from the plan with fittings taken off. Drops and risers are added from the heights you set. Weights leave out seams on straight duct, flanges, hangers and waste.</p>
        <p>Patterns are to finished inside size. {project.settings.bendOn ? 'They allow for metal thickness and bends.' : 'They ignore metal thickness and bend allowance, which you can switch on in Settings.'}</p>
      </section>
    </div></div>
  );
}
