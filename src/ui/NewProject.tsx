import { useState } from 'react';
import { DEFAULTS, LIMITS, newProject, writeProject } from '../core/schema';
import { DUST, type Shape } from '../core/types';
import { DUST_SAFETY } from '../core/safety';
import { saver, useStore } from '../state/store';
import { folderSupported, pickFolder } from './files';
import { importText } from '../storage/library';
import { Screen } from './Header';
import { SYSTEM_NAME, go, type System } from './Home';
import { SHAPES } from './Settings';

export function NewProject({ system }: { system: System }) {
  const dust = system === 'dust';
  const { status } = useStore();
  const [name, setName] = useState('');
  const [customer, setCustomer] = useState('');
  const [size, setSize] = useState({ length: String(DEFAULTS.length), width: String(DEFAULTS.width), wallHeight: String(DEFAULTS.wallHeight) });
  const [shape, setShape] = useState<Shape>(DEFAULTS.shape);
  const [error, setError] = useState('');

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const p = newProject(name.trim(), { length: +size.length, width: +size.width, wallHeight: +size.wallHeight, shape, ...(dust && DUST) }, customer.trim());
      go(await importText(writeProject(p), name));
    } catch (x) { setError('Could not create the project: ' + (x as Error).message); }
  };
  const dim = (k: keyof typeof size, label: string) => (
    <label className="field">{label}<input type="number" required step="any" min={LIMITS[k][0]} max={LIMITS[k][1]} value={size[k]} onChange={(e) => setSize({ ...size, [k]: e.target.value })} /></label>
  );
  return (
    <Screen>
      <h1>New {SYSTEM_NAME[system].toLowerCase()} project</h1>
      {error && <p className="banner" role="alert">{error}</p>}
      <form className="new" onSubmit={create}>
        <label className="field">Project name<input required autoFocus maxLength={60} pattern=".*\S.*" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Customer or site (optional)<input maxLength={100} value={customer} onChange={(e) => setCustomer(e.target.value)} /></label>
        {dust && <p className="mut">{DUST_SAFETY}</p>}
        <h3>Building</h3>
        <div className="three">{dim('length', 'Length, ft')}{dim('width', 'Width, ft')}{dim('wallHeight', 'Wall height, ft')}</div>
        {!dust && <label className="field">Duct shape
          <select value={shape} onChange={(e) => setShape(e.target.value as Shape)}>{SHAPES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        </label>}
        <p>
          <b>Saves to: </b>
          {status.folderName && !status.needsReconnect ? `the folder "${status.folderName}", and this browser` : 'this browser'}
          {folderSupported() && !status.folderName && <> <button type="button" onClick={() => pickFolder().then((f) => f && saver.connect(f)).catch((x) => setError(x.message))}>Choose a folder</button></>}
          {status.needsReconnect && <> <button type="button" onClick={() => void saver.reconnect()}>Reconnect folder</button></>}
        </p>
        <p className="mut">You can change all of this later under Settings.</p>
        <button className="go" type="submit">Create project</button>
      </form>
    </Screen>
  );
}
