import { useMemo } from 'react';
import { calc } from '../core/calc';
import { remove, splitAir } from '../core/edit';
import { whole } from '../core/format';
import { LIMITS } from '../core/schema';
import { parseSize } from '../core/sizing';
import { ITEM_NAME, type Duct, type Item, type Opening, type Project, type Room, type Settings } from '../core/types';
import { useStore } from '../state/store';
import { Field } from './Field';

type ListKey = 'rooms' | 'ducts' | 'items' | 'openings';
const sizeCheck = (v: string) => (!v || parseSize(v) ? null : 'Type a size like 14 or 20x12');

export function SidePanel() {
  const project = useStore((s) => s.project)!;
  const sel = useStore((s) => s.sel);
  const { preview, commit } = useStore.getState();
  const c = useMemo(() => calc(project), [project]);

  const patch = <T extends { id: string }>(list: ListKey, id: string, change: Partial<T>): Project => ({
    ...project,
    [list]: (project[list] as unknown as T[]).map((o) => {
      if (o.id !== id) return o;
      const next = { ...o, ...change };
      for (const key of Object.keys(next) as (keyof T)[]) if (next[key] === undefined) delete next[key];
      return next;
    }),
  });
  const num = <T extends { id: string }>(list: ListKey, o: T, k: keyof T & string, label: string, min = 0) => (
    <Field label={label} type="number" min={min} value={o[k] as number}
      onPreview={(v) => preview(patch<T>(list, o.id, { [k]: +v } as Partial<T>))}
      onCommit={(v) => commit(patch<T>(list, o.id, { [k]: +v } as Partial<T>))} />
  );
  const str = <T extends { id: string }>(list: ListKey, o: T, k: keyof T & string, label: string, placeholder = '', check?: (v: string) => string | null) => {
    const change = (v: string) => patch<T>(list, o.id, { [k]: v || (k === 'name' ? '' : undefined) } as Partial<T>);
    return <Field label={label} value={(o[k] as string) ?? ''} placeholder={placeholder} check={check} onPreview={(v) => preview(change(v))} onCommit={(v) => commit(change(v))} />;
  };
  const del = () => {
    if (!sel || sel.kind === 'fitting') return;
    commit(remove(project, sel));
    useStore.setState({ sel: null });
  };
  const delButton = <button onClick={del} title="Delete (Delete key)">Delete</button>;

  if (sel?.kind === 'fitting' && c.F[sel.id]) {
    const q = c.F[sel.id];
    return (
      <div className="panel">
        <h2>{q.label}</h2>
        <p className="mut">{q.qty} on the plan</p>
        <button className="go" onClick={() => { useStore.setState({ current: { src: 'plan', label: sel.id } }); location.hash = `#/p/${project.id}/fittings`; }}>Open drawing</button>
      </div>
    );
  }
  if (sel?.kind === 'item') {
    const o = project.items.find((x) => x.id === sel.id);
    if (o) return (
      <div className="panel" key={o.id}>
        <h2>{ITEM_NAME[o.type]}</h2>
        {num<Item>('items', o, 'cfm', 'Airflow, CFM')}
        {o.type !== 'fan' && str<Item>('items', o, 'open', o.type === 'unit' ? 'Unit opening, in (14 or 20x12)' : 'Grille or boot opening, in', 'Same as the duct', sizeCheck)}
        {str<Item>('items', o, 'name', 'Name')}
        {delButton}
      </div>
    );
  }
  if (sel?.kind === 'room') {
    const o = project.rooms.find((x) => x.id === sel.id);
    if (o) return (
      <div className="panel" key={o.id}>
        <h2>Room</h2>
        {str<Room>('rooms', o, 'name', 'Name')}
        <div className="two">{num<Room>('rooms', o, 'w', 'Length, ft', 1)}{num<Room>('rooms', o, 'h', 'Width, ft', 1)}</div>
        <p className="mut">{whole(o.w * o.h)} ft²</p>
        {delButton}
      </div>
    );
  }
  if (sel?.kind === 'opening') {
    const o = project.openings.find((x) => x.id === sel.id);
    if (o) return (
      <div className="panel" key={o.id}>
        <h2>Wall opening</h2>
        {str<Opening>('openings', o, 'name', 'Name', 'Overhead door, window…')}
        {num<Opening>('openings', o, 'width', 'Width, ft', 0.5)}
        {delButton}
      </div>
    );
  }
  if (sel?.kind === 'duct') {
    const o = project.ducts.find((x) => x.id === sel.id);
    if (o) return (
      <div className="panel" key={o.id}>
        <h2>Duct</h2>
        <table><tbody>
          {c.E.filter((e) => e.duct === o.id).map((e, i) => <tr key={i}><td>{e.s.t}, {+e.len.toFixed(1)} ft</td><td>{whole(e.q)} CFM<br />{whole(e.v)} ft/min</td></tr>)}
        </tbody></table>
        <label className="field">Shape
          <select value={o.shape ?? ''} onChange={(e) => commit(patch<Duct>('ducts', o.id, { shape: (e.target.value || undefined) as Duct['shape'] }))}>
            <option value="">Same as the building</option><option value="round">Round</option><option value="rect">Rectangular</option>
          </select>
        </label>
        {str<Duct>('ducts', o, 'size', 'Force a size, in (14 or 20x12)', 'Automatic', sizeCheck)}
        <p className="mut">Drag an end circle to change the length.</p>
        {delButton}
      </div>
    );
  }

  const s = project.settings;
  const setting = (k: keyof Settings, label: string, step?: number) => (
    <Field label={label} type="number" min={LIMITS[k][0]} max={LIMITS[k][1]} step={step} value={s[k]}
      disabled={k === 'maxDuctHeight' && s.shape === 'round'}
      onPreview={(v) => preview({ ...project, settings: { ...s, [k]: +v } })}
      onCommit={(v) => commit({ ...project, settings: { ...s, [k]: +v } })} />
  );
  return (
    <div className="panel">
      <h2>Building and duct rules</h2>
      <Field label="Customer or site" value={project.customer} onCommit={(v) => commit({ ...project, customer: v })} />
      <div className="two">
        {setting('length', 'Length, ft')}
        {setting('width', 'Width, ft')}
        {setting('wallHeight', 'Wall height, ft')}
        <label className="field">Duct shape
          <select value={s.shape} onChange={(e) => commit({ ...project, settings: { ...s, shape: e.target.value as Settings['shape'] } })}>
            <option value="round">Round</option><option value="rect">Rectangular</option>
          </select>
        </label>
        {setting('maxDuctHeight', 'Tallest duct, in')}
        {setting('friction', 'Friction, in. w.g. per 100 ft', 0.01)}
        {setting('maxVelocity', 'Fastest air, ft/min', 50)}
        <label className="field">Snap to
          <select value={s.snap} onChange={(e) => commit({ ...project, settings: { ...s, snap: +e.target.value } })}>
            {[...new Set([0, 1, 3, 6, 12, 24, s.snap])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n ? n + ' in' : 'Off'}</option>)}
          </select>
        </label>
      </div>
      <p className="mut">Tap a duct, outlet, fan or room to change it.</p>
      <button onClick={() => commit(splitAir(project))}>Split unit air evenly over outlets</button>
    </div>
  );
}
