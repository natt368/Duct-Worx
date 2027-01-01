import { useMemo, useState, type ReactNode } from 'react';
import { calcOf } from './calcOf';
import { reversed } from '../core/calc';
import { remove, setLength, splitAir } from '../core/edit';
import { feet, parseFeet, whole } from '../core/format';
import { roomAir } from '../core/report';
import { parseSize } from '../core/sizing';
import { BINS, dustBin, ITEM_NAME, MACHINES, OPENINGS, itemName, openingRise, ROOM_USES, type Duct, type Item, type Opening, type Project, type Room } from '../core/types';
import { useStore, type Selection } from '../state/store';
import { Field } from './Field';
import { Icon } from './Icon';
import { JobSettings, SHAPES } from './Settings';

type ListKey = 'rooms' | 'ducts' | 'items' | 'openings';
import { sideNames } from './DrawSide';
type Side = 'top' | 'bottom' | 'left' | 'right';
const wallOf = (p: Project, o: Opening): Side => (o.vertical ? (o.x > p.settings.length / 2 ? 'right' : 'left') : o.y > p.settings.width / 2 ? 'bottom' : 'top');
/* distance from the wall's corner to the near edge of the opening */
const fromCorner = (o: Opening) => Math.round(((o.vertical ? o.y : o.x) - o.width / 2) * 100) / 100;
function onSide(p: Project, o: Opening, side: Side, from: number): Partial<Opening> {
  const { length: L, width: W } = p.settings, vertical = side === 'left' || side === 'right';
  const along = Math.min(Math.max(o.width / 2, from + o.width / 2), (vertical ? W : L) - o.width / 2);
  return vertical ? { vertical, x: side === 'right' ? L : 0, y: along } : { vertical, x: along, y: side === 'bottom' ? W : 0 };
}
const sizeCheck = (v: string) => (!v || parseSize(v) ? null : 'Type a size like 14 or 20x12');

function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="panel">
      <div className="hd"><h2>{title}</h2><button className="close" onClick={onClose} aria-label="Close panel" title="Close panel"><Icon name="close" /></button></div>
      {children}
    </div>
  );
}

/** What is selected, in plain words, or null when nothing on the drawing is. */
export function selectedName(project: Project, sel: Selection): string | null {
  if (!sel) return null;
  if (sel.kind === 'fitting') return sel.id in calcOf(project).F ? 'fitting' : null;
  if (sel.kind === 'item') { const i = project.items.find((x) => x.id === sel.id); return i ? itemName(project.settings, i.type).toLowerCase() : null; }
  if (sel.kind === 'room') return project.rooms.some((x) => x.id === sel.id) ? 'room' : null;
  if (sel.kind === 'opening') { const o = project.openings.find((x) => x.id === sel.id); return o ? (o.kind ? OPENINGS[o.kind].label.toLowerCase() : 'wall opening') : null; }
  return project.ducts.some((x) => x.id === sel.id) ? 'duct' : null;
}

/** The one panel on the right: the selected thing on the plan, otherwise the job settings. */
export function SidePanel({ selection, onClose }: { selection: boolean; onClose: () => void }) {
  /* the collector whose bin was set to Other size, so the choice stays shown while its numbers match a standard bin */
  const [binPick, setBinPick] = useState<string | null>(null);
  const project = useStore((s) => s.project)!;
  const picked = useStore((s) => s.sel), sel = selection ? picked : null;
  const { preview, commit } = useStore.getState();
  const c = useMemo(() => calcOf(project), [project]);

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
    <Field label={label} type="number" min={min} value={Math.round((o[k] as number) * 1000) / 1000}
      onPreview={(v) => preview(patch<T>(list, o.id, { [k]: +v } as Partial<T>))}
      onCommit={(v) => commit(patch<T>(list, o.id, { [k]: +v } as Partial<T>))} />
  );
  const str = <T extends { id: string }>(list: ListKey, o: T, k: keyof T & string, label: string, placeholder = '', check?: (v: string) => string | null) => {
    const change = (v: string) => patch<T>(list, o.id, { [k]: v || (k === 'name' ? '' : undefined) } as Partial<T>);
    return <Field label={label} value={(o[k] as string) ?? ''} placeholder={placeholder} check={check} onPreview={(v) => preview(change(v))} onCommit={(v) => commit(change(v))} />;
  };
  /* a height or number that can be left blank to use the usual value */
  const optional = <T extends { id: string }>(list: ListKey, o: T, k: keyof T & string, label: string, placeholder: string, max = 60, min = k === 'ceiling' ? 1 : 0) => {
    const change = (v: string) => patch<T>(list, o.id, { [k]: v.trim() === '' ? undefined : +v } as Partial<T>);
    /* never a value the project file would refuse when it is opened again */
    const check = (v: string) => (v.trim() === '' || (isFinite(+v) && +v >= min && +v <= max) ? null : `A number from ${min} to ${max}, or blank`);
    return <Field label={label} value={(o[k] as number | undefined) ?? ''} placeholder={placeholder} check={check} onPreview={(v) => preview(change(v))} onCommit={(v) => commit(change(v))} />;
  };
  const del = () => {
    if (!sel || sel.kind === 'fitting') return;
    commit(remove(project, sel));
    useStore.setState({ sel: null });
  };
  const delButton = <button className="danger" onClick={del} title="Delete (Delete key)">Delete</button>;

  if (sel?.kind === 'fitting' && c.F[sel.id]) {
    const q = c.F[sel.id];
    return (
      <Panel title={q.label} onClose={onClose}>
        <p className="mut">{q.qty} on the plan</p>
        <table><tbody>
          <tr><td>Connection</td><td>{project.joins?.[q.label] ?? project.settings.join ?? 'Not set'}</td></tr>
          {project.notes?.[q.label] && <tr><td>Note</td><td>{project.notes[q.label]}</td></tr>}
        </tbody></table>
        <button className="go" onClick={() => { useStore.setState({ current: { src: 'plan', label: sel.id } }); location.hash = `#/p/${project.id}/fittings`; }}>Open pattern, notes and connection</button>
      </Panel>
    );
  }
  const dust = project.settings.system === 'dust';
  /* the inlet height the 3D view uses: its own, else its duct's, else the usual */
  const binAt = (i: Item) => dustBin(i, i.z ?? c.E.find((e) => e.from.x === i.x && e.from.y === i.y)?.z ?? project.settings.ductElevation, project);
  if (sel?.kind === 'item') {
    const o = project.items.find((x) => x.id === sel.id);
    if (o) return (
      <Panel key={o.id} onClose={onClose} title={itemName(project.settings, o.type)}>
        {dust && o.type === 'out' && (
          <label className="field">Machine
            <select value={MACHINES.some((m) => m.name === o.name) ? o.name : ''} onChange={(e) => { const m = MACHINES.find((x) => x.name === e.target.value); if (m) commit(patch<Item>('items', o.id, { name: m.name, cfm: m.cfm, open: m.port })); }}>
              <option value="" disabled>Another machine</option>
              {MACHINES.map((m) => <option key={m.name}>{m.name}</option>)}
            </select>
          </label>
        )}
        {num<Item>('items', o, 'cfm', dust && o.type === 'unit' ? 'Rated airflow, CFM' : 'Airflow, CFM')}
        {o.type !== 'fan' && str<Item>('items', o, 'open', dust ? (o.type === 'unit' ? 'Collector inlet, in (6 or 8)' : 'Port size on the machine, in (4)') : o.type === 'unit' ? 'Unit opening, in (14 or 20x12)' : 'Outlet size, in (24x12 or 14)', 'Same as the duct', sizeCheck)}
        {o.type === 'unit' && (
          <>
            <h3>{dust ? 'Collector' : 'Unit'} size</h3>
            <div className="flds">
              {optional<Item>('items', o, 'w', 'Width, ft', '5', 100, 0.5)}
              {optional<Item>('items', o, 'd', 'Depth, ft', '5', 100, 0.5)}
              {optional<Item>('items', o, 'h', 'Height, ft', '4', 100, 0.5)}
            </div>
            <p className="mut">Width runs left to right on the plan, depth top to bottom. Ducts can join any side; each one starts at the side it leaves by.</p>
            {dust && (
              <>
                <label className="field">Dust bin
                  <select value={binPick === o.id ? 'custom' : o.binD || o.binH ? BINS.find((b) => b.d === o.binD && b.h === o.binH)?.name ?? 'custom' : ''} onChange={(e) => {
                    const v = e.target.value, b = BINS.find((x) => x.name === v);
                    setBinPick(v === 'custom' ? o.id : null);
                    commit(patch<Item>('items', o.id, v === '' ? { binD: undefined, binH: undefined } : b ? { binD: b.d, binH: b.h } : { binD: o.binD ?? 22, binH: o.binH ?? 30 }));
                  }}>
                    <option value="">None</option>
                    {BINS.map((b) => <option key={b.name} value={b.name}>{b.name} ({b.d}" × {b.h}")</option>)}
                    <option value="custom">Other size</option>
                  </select>
                </label>
                {(o.binD || o.binH || binPick === o.id) && (
                  <div className="flds">
                    {optional<Item>('items', o, 'binD', 'Bin across, in', '22', 120, 4)}
                    {optional<Item>('items', o, 'binH', 'Bin tall, in', '30', 240, 4)}
                  </div>
                )}
                {(() => { const b = binAt(o); return b && <p className={b.clear ? 'mut' : 'bad'}>{b.under ? 'It stands on the floor under the collector, with 3" over it for the lid.' : b.clear ? 'No room under the collector at this height, so it stands on the floor beside it, on a side no duct leaves by.' : 'No room under the collector, and no free side inside the building. Move the collector or raise it.'}</p>; })()}
              </>
            )}
            {str<Item>('items', o, 'out', dust ? 'Collector outlet, in (6 or 8)' : 'Fresh air intake, in (14 or 20x12)', 'Same as the duct', sizeCheck)}
            <p>
              {sideNames(dust).map((name, i) => <button key={name} onClick={() => useStore.setState({ tool: 'duct', sel: null, drawSecond: i === 1 })}>Draw duct from the {name.toLowerCase()}</button>)}
            </p>
          </>
        )}
        {dust && o.type === 'out' && <p className="mut">Airflow and port are starting numbers. Use the maker's figures for your machine if you have them.</p>}
        {o.type === 'fan' && (
          <>
            {str<Item>('items', o, 'open', 'Inlet opening, in (24x24 or 18)', 'Not set', sizeCheck)}
            {str<Item>('items', o, 'out', 'Outlet opening, in (24x24 or 18)', 'Not set', sizeCheck)}
          </>
        )}
        {o.type !== 'out' && !dust && (
          <>
            <label className="field">Air blows
              <select value={o.dir ?? ''} onChange={(e) => commit(patch<Item>('items', o.id, { dir: (e.target.value || undefined) as Item['dir'] }))}>
                <option value="">{o.type === 'unit' ? 'Along the duct' : 'Out the nearest wall'}</option>
                <option value="right">To the right</option>
                <option value="down">Toward the bottom</option>
                <option value="left">To the left</option>
                <option value="up">Toward the top</option>
                {o.type === 'fan' && <option value="roof">Up through the roof</option>}
              </select>
            </label>
            {reversed(project, o) && <p><button onClick={() => commit(patch<Item>('items', o.id, { dir: reversed(project, o)! }))}>Reverse airflow</button></p>}
            <p className="mut">This turns the arrow on the drawings. It does not move any duct or change the sizes.</p>
          </>
        )}
        {o.type === 'out' && !dust && (
          <>
            <p className="mut">The first number runs left to right on the plan. A size different from the duct adds a transition to the materials.</p>
            <p><button onClick={() => commit({ ...project, items: project.items.map((i) => { if (i.type !== 'out') return i; const n = { ...i, open: o.open }; if (!o.open) delete n.open; return n; }) })}>Use this size for all outlets</button></p>
          </>
        )}
        {optional<Item>('items', o, 'z', o.type === 'unit' ? (dust ? 'Inlet height (centre), ft' : 'Connection height (centre), ft') : 'Height above floor, ft', o.type === 'fan' ? 'Near the top of the wall' : 'Same as the duct')}
        {o.type === 'out' && (
          <p><button onClick={() => commit({ ...project, items: project.items.map((i) => { if (i.type !== 'out') return i; const n = { ...i, z: o.z }; if (o.z === undefined) delete n.z; return n; }) })}>Use this height for all {dust ? 'machines' : 'outlets'}</button></p>
        )}
        {str<Item>('items', o, 'name', 'Name', 'Optional')}
        {o.type === 'unit' && !dust && <p><button onClick={() => commit(splitAir(project))} disabled={!project.items.some((i) => i.type === 'out')}>Split unit air evenly over outlets</button></p>}
        {delButton}
      </Panel>
    );
  }
  if (sel?.kind === 'room') {
    const o = project.rooms.find((x) => x.id === sel.id);
    if (o) {
      const a = roomAir(project, c, o), byAch = o.ach !== undefined;
      return (
        <Panel key={o.id} onClose={onClose} title="Room">
          {str<Room>('rooms', o, 'name', 'Name')}
          <label className="field">Use
            <select value={o.use ?? 'shop'} onChange={(e) => commit(patch<Room>('rooms', o.id, { use: e.target.value as Room['use'] }))}>
              {ROOM_USES.map((u) => <option key={u} value={u}>{u[0].toUpperCase() + u.slice(1)}</option>)}
            </select>
          </label>
          <div className="two">
            {num<Room>('rooms', o, 'w', 'Length, ft', 1)}{num<Room>('rooms', o, 'h', 'Width, ft', 1)}
            {num<Room>('rooms', o, 'x', 'From left wall, ft')}{num<Room>('rooms', o, 'y', 'From top wall, ft')}
          </div>
          {optional<Room>('rooms', o, 'ceiling', 'Ceiling height, ft', `${project.settings.wallHeight} (wall height)`)}
          <p className="mut">{whole(a.area)} ft², {whole(a.volume)} ft³</p>
          <label className="field">Air target set by
            <select value={byAch ? 'ach' : 'cfm'} onChange={(e) => commit(patch<Room>('rooms', o.id, e.target.value === 'ach' ? { ach: 0, cfm: undefined } : { ach: undefined, cfm: a.target || undefined }))}>
              <option value="cfm">CFM</option><option value="ach">Air changes per hour</option>
            </select>
          </label>
          {byAch
            ? optional<Room>('rooms', o, 'ach', 'Air changes per hour', 'Type your rate', 1000)
            : optional<Room>('rooms', o, 'cfm', 'Target, CFM', 'None', 10000000)}
          <p className={a.short ? 'bad' : ''}>
            Outlets here supply {whole(a.supplied)} CFM{a.target > 0 && ` of ${whole(a.target)} CFM wanted${a.short ? `: ${whole(a.target - a.supplied)} short` : ''}`}.
          </p>
          <p className="mut">Air change rates are yours to choose. Confirm any rate with local code.</p>
          {delButton}
        </Panel>
      );
    }
  }
  if (sel?.kind === 'opening') {
    const o = project.openings.find((x) => x.id === sel.id);
    if (o) return (
      <Panel key={o.id} onClose={onClose} title={o.kind ? OPENINGS[o.kind].label : 'Wall opening'}>
        <label className="field">Type
          <select value={o.kind ?? ''} onChange={(e) => { const kind = (e.target.value || undefined) as Opening['kind']; commit(patch<Opening>('openings', o.id, { kind, height: undefined, sill: undefined, ...(kind && { width: OPENINGS[kind].width }) })); }}>
            <option value="">Plain opening</option>
            {Object.entries(OPENINGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        {num<Opening>('openings', o, 'width', 'Width, ft', 0.5)}
        {optional<Opening>('openings', o, 'height', 'Height, ft', String(openingRise(o).height))}
        {optional<Opening>('openings', o, 'sill', 'Bottom above floor, ft', String(openingRise(o).sill))}
        <label className="field">Wall
          <select value={wallOf(project, o)} onChange={(e) => commit(patch<Opening>('openings', o.id, onSide(project, o, e.target.value as Side, fromCorner(o))))}>
            <option value="top">Top of the plan</option><option value="bottom">Bottom of the plan</option><option value="left">Left of the plan</option><option value="right">Right of the plan</option>
          </select>
        </label>
        <Field label={`Distance from the ${o.vertical ? 'top' : 'left'} corner, ft`} value={fromCorner(o)} check={(v) => (v.trim() !== '' && isFinite(+v) && +v >= 0 ? null : 'A number, 0 or more')}
          onPreview={(v) => preview(patch<Opening>('openings', o.id, onSide(project, o, wallOf(project, o), +v)))} onCommit={(v) => commit(patch<Opening>('openings', o.id, onSide(project, o, wallOf(project, o), +v)))} />
        {str<Opening>('openings', o, 'name', 'Name', 'Optional')}
        {delButton}
      </Panel>
    );
  }
  if (sel?.kind === 'duct') {
    const o = project.ducts.find((x) => x.id === sel.id);
    if (o) return (
      <Panel key={o.id} onClose={onClose} title="Duct">
        <table><tbody>
          {c.E.filter((e) => e.duct === o.id).map((e, i) => <tr key={i}><td>{e.s.t}, {+e.len.toFixed(1)} ft</td><td>{whole(e.q)} CFM<br />{whole(e.v)} ft/min</td></tr>)}
        </tbody></table>
        {project.settings.system !== 'dust' && <label className="field">Shape
          <select value={o.shape ?? ''} onChange={(e) => commit(patch<Duct>('ducts', o.id, { shape: (e.target.value || undefined) as Duct['shape'] }))}>
            <option value="">Same as Settings</option>{SHAPES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </label>}
        {str<Duct>('ducts', o, 'size', 'Force a size, in (14 or 20x12)', 'Automatic', sizeCheck)}
        {optional<Duct>('ducts', o, 'z', 'Height to duct centre, ft', `${project.settings.ductElevation} (from Settings)`)}
        <Field label="Length, ft (moves the free end)" value={feet(Math.hypot(o.x2 - o.x1, o.y2 - o.y1))}
          check={(v) => { const n = parseFeet(v); if (n === null || n < 0.5) return "Type like 12.5 or 12' 6"; const r = setLength(project, o.id, n); return typeof r === 'string' ? r : null; }}
          onCommit={(v) => { const r = setLength(project, o.id, parseFeet(v)!); if (typeof r !== 'string') commit(r); }} />
        <p className="mut">Or, in 2D, drag an end circle.</p>
        {delButton}
      </Panel>
    );
  }

  return <Panel title="Settings" onClose={onClose}><JobSettings /></Panel>;
}
