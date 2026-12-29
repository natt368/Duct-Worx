import { SAFETY, TEST_PIECE } from '../core/safety';

export function Help() {
  return (
    <div className="help">
      <h1>Help</h1>
      <p className="notice">{SAFETY} {TEST_PIECE}</p>
      <h3>Laying out a job</h3>
      <ol>
        <li>Place the makeup air unit.</li>
        <li>Choose Duct and drag from the unit to where the air should go. Type a length and press Enter for an exact run.</li>
        <li>Add outlets and exhaust fans. Sizes, airflow and fittings work themselves out.</li>
        <li>Set heights: the usual duct height is under Settings. A single duct, outlet or fan can have its own, and drops and risers are added for you.</li>
        <li>To trace a floor plan, open Settings, add the picture or PDF, then press Set scale and tap two points a known distance apart.</li>
        <li>Press 3D to look at the job, turn it and tap parts to change them.</li>
        <li>Settings, at the top of every page, holds the building size, duct rules, gauge, seams and temperatures.</li>
        <li>Check the list at the bottom, then open Fittings for patterns and Materials for the list.</li>
      </ol>
      <h3>Keys</h3>
      <table className="keys"><tbody>
        {[['V', 'Select'], ['R', 'Room'], ['D', 'Duct'], ['O', 'Outlet'], ['M', 'Measure'], ['Tab', 'Switch 2D and 3D, while the drawing has focus'], ['Arrow keys', 'Move the drawing, while it has focus'], ['Delete', 'Remove what is selected'], ['Esc', 'Stop drawing or clear the selection'], ['Ctrl+S', 'Save'], ['Ctrl+Z', 'Undo'], ['Ctrl+Y', 'Redo']].map(([k, t]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{t}</td></tr>)}
      </tbody></table>
      <h3>Where your work is kept</h3>
      <p>Every change is kept in this browser straight away. Clearing the browser's data erases that copy, so also connect a folder (Chrome or Edge) or download the project file. Nothing is sent to any server.</p>
    </div>
  );
}
