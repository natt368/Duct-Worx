import { SAFETY, TEST_PIECE } from '../core/safety';

export function Help() {
  return (
    <div className="help">
      <h1>Help</h1>
      <p className="notice">{SAFETY} {TEST_PIECE}</p>
      <p><a className="button" href={import.meta.env.BASE_URL + 'manual.html'} target="_blank" rel="noopener">Open the user manual (with pictures)</a></p>
      <h3>Dust collection</h3>
      <p>Pick Dust collection on the first page. Place the Collector, draw duct from it, then tap each Machine and check its airflow and port size. Under Settings, say how many machines run at once.</p>
      <h3>Laying out a makeup air job</h3>
      <ol>
        <li>Place the makeup air unit.</li>
        <li>Choose Duct and drag from the unit to where the air should go. Type a length and press Enter for an exact run.</li>
        <li>To join two ducts that are apart, choose Connect, tap the first and then the second. The run between them is drawn for you.</li>
        <li>Things snap to the grid. Pick how fine with Snap, at the bottom of the drawing; zoom in to see the finer lines.</li>
        <li>Add outlets and exhaust fans. Sizes, airflow and fittings work themselves out.</li>
        <li>Set heights: the usual duct height is under Settings. A single duct, outlet or fan can have its own, and drops and risers are added for you.</li>
        <li>To trace a floor plan, open Settings, add the picture or PDF, then press Set scale and tap two points a known distance apart.</li>
        <li>Press 3D to look at the job, turn it and tap parts to change them.</li>
        <li>Settings, at the top of every page, holds the building size, duct rules, gauge, seams and temperatures.</li>
        <li>Check the list at the bottom, then open Fittings for patterns and Materials for the list.</li>
      </ol>
      <h3>Keys</h3>
      <table className="keys"><tbody>
        {[['V', 'Select'], ['R', 'Room'], ['D', 'Duct'], ['C', 'Connect'], ['O', 'Outlet'], ['M', 'Measure'], ['Tab', 'Switch 2D and 3D, while the drawing has focus'], ['Arrow keys', 'Move the drawing, while it has focus'], ['. and ,', 'Select the next or previous thing on the plan'], ['Shift+arrows', 'Move the selected thing by one snap step'], ['Enter', 'Type in the selected thing\u2019s settings'], ['Delete', 'Remove what is selected'], ['Esc', 'Stop drawing or clear the selection; press again to leave the drawing'], ['Ctrl+S', 'Save'], ['Ctrl+Z', 'Undo'], ['Ctrl+Y', 'Redo']].map(([k, t]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{t}</td></tr>)}
      </tbody></table>
      <h3>Where your work is kept</h3>
      <p>Every change is kept in this browser straight away. Clearing the browser's data erases that copy, so also connect a folder (Chrome or Edge) or download the project file. Nothing is sent to any server.</p>
      <p>With a folder connected, the last 10 versions of each project are kept in “DUCT WORX backups” inside it. To go back, open Settings and press See backups.</p>
      <h3>Without internet</h3>
      <p>After one visit, DUCT WORX opens and works with no internet. To give it its own icon and window, press the install button on the projects page, or use your browser's menu: Install or Add to Home screen.</p>
      <p>A new version arrives the next time you reload with internet.</p>
    </div>
  );
}
