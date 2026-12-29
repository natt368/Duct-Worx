import { Suspense, lazy, useEffect, useState } from 'react';
import { remove } from '../core/edit';
import { TEST_PIECE } from '../core/safety';
import { STATE_TEXT } from '../storage/saver';
import { saver, useStore, type Tool } from '../state/store';
import { BottomBar } from './BottomBar';
import { allDxf, jobPdf, projectFile } from './exports';
import { Field } from './Field';
import { Fittings } from './Fittings';
import { Help } from './Help';
import { Materials } from './Materials';
import { Plan } from './Plan';
import { SidePanel } from './SidePanel';

/* 3D is large, so it is only loaded when first opened */
const View3D = lazy(() => import('./View3D'));

const TOOLS: [Tool, string, string, string?][] = [
  ['select', 'Select', '↖', 'V'], ['room', 'Room', '▭', 'R'], ['opening', 'Wall opening', '╫'], ['duct', 'Duct', '═', 'D'],
  ['out', 'Outlet', '⊠', 'O'], ['unit', 'Makeup unit', '■'], ['fan', 'Exhaust fan', '✣'], ['measure', 'Measure', '↔', 'M'],
];

export function Workspace({ view }: { view: string }) {
  const project = useStore((s) => s.project)!;
  const { tool, status, past, future, mode } = useStore();
  const [panel, setPanel] = useState(() => innerWidth > 800);
  const [menu, setMenu] = useState(false);
  const [note, setNote] = useState('');
  const { commit, undo, redo } = useStore.getState();
  const plan = view === 'plan';

  const save = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    void saver.flush(true).then(() => { if (!saver.connected) setNote('Kept in this browser. To keep a file too, use Export, then Project file.'); });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === 's') { e.preventDefault(); save(); return; }
      if (/INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return;
      if (mod && k === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); return; }
      if (mod && k === 'y') { e.preventDefault(); redo(); return; }
      if (mod || e.altKey || !plan) return;
      /* Tab switches 2D and 3D only while the drawing itself has focus, so it still moves between controls */
      if (k === 'tab' && !e.shiftKey && (e.target as HTMLElement).closest('.plan')?.matches(':focus')) {
        e.preventDefault();
        useStore.setState((s) => ({ mode: s.mode === '2d' ? '3d' : '2d' }));
        return;
      }
      const t = TOOLS.find((x) => x[3]?.toLowerCase() === k);
      if (t) { useStore.setState({ tool: t[0] }); return; }
      const { sel, project: p } = useStore.getState();
      if ((k === 'delete' || k === 'backspace') && sel && sel.kind !== 'fitting') { e.preventDefault(); commit(remove(p!, sel)); useStore.setState({ sel: null }); }
      else if (k === 'escape') useStore.setState({ sel: null, tool: 'select' });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [plan]);

  const exporting = (fn: () => unknown) => { setMenu(false); try { fn(); } catch (e) { setNote((e as Error).message); } };
  const link = (to: string, label: string) => <a href={`#/p/${project.id}${to && '/' + to}`} aria-current={view === (to || 'plan') ? 'page' : undefined}>{label}</a>;

  return (
    <div className="work">
      <header className="top">
        <a className="back" href="#/" title="Back to projects">‹ Projects</a>
        <div className="name"><Field label="Project name" value={project.name} check={(v) => (v.trim() ? null : 'A name is needed')} onCommit={(v) => commit({ ...useStore.getState().project!, name: v.trim() })} /></div>
        <span className={'status ' + status.state} role="status" data-testid="status">{STATE_TEXT[status.state]}</span>
        <button onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)">Undo</button>
        <button onClick={redo} disabled={!future.length} title="Redo (Ctrl+Y)">Redo</button>
        <nav aria-label="Views">{link('', 'Plan')}{link('fittings', 'Fittings')}{link('materials', 'Materials')}{link('help', 'Help')}</nav>
        <span className="seg" role="group" aria-label="Drawing mode">
          {(['2d', '3d'] as const).map((m) => (
            <button key={m} aria-pressed={mode === m} title="Switch with Tab while the drawing has focus"
              onClick={() => { useStore.setState({ mode: m, tool: 'select' }); if (!plan) location.hash = `#/p/${project.id}`; }}>{m.toUpperCase()}</button>
          ))}
        </span>
        <button onClick={save} title="Save (Ctrl+S)">Save</button>
        <div className="menu">
          <button aria-expanded={menu} onClick={() => setMenu(!menu)}>Export ▾</button>
          {menu && (
            <div className="drop">
              <button onClick={() => exporting(() => projectFile(project))}>Project file (.ductworx)</button>
              <button onClick={() => exporting(() => jobPdf(project))}>Job drawings (PDF)</button>
              <button onClick={() => exporting(() => allDxf(project))}>All fitting patterns (DXF)</button>
              <p className="mut">{TEST_PIECE}</p>
            </div>
          )}
        </div>
        <button title="Full screen" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}>Full screen</button>
      </header>
      {status.conflict && (
        <div className="banner" role="alert">
          <span>{status.message} Your changes are kept in this browser; the file has not been touched.</span>
          <button className="go" onClick={() => void saver.keepBoth()}>Keep both</button>
        </div>
      )}
      {!status.conflict && (status.message || status.needsReconnect || note) && (
        <div className="banner" role="alert">
          <span>{status.message || (status.needsReconnect ? `The folder "${status.folderName}" needs your permission again.` : note)}</span>
          {status.needsReconnect && <button className="go" onClick={() => void saver.reconnect()}>Reconnect folder</button>}
          <button onClick={() => { setNote(''); saver.dismiss(); }}>Close</button>
        </div>
      )}
      <main className="mid">
        {plan ? (
          <>
            {mode === '2d' && <div className="tools" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
              {TOOLS.map(([t, label, icon, k]) => (
                <button key={t} aria-pressed={tool === t} title={k ? `${label} (${k})` : label} onClick={() => useStore.setState({ tool: t })}>
                  <span aria-hidden="true">{icon}</span>{label}
                </button>
              ))}
            </div>}
            {mode === '2d' ? <Plan key={project.id} /> : <Suspense fallback={<div className="plan"><p className="hint">Loading 3D…</p></div>}><View3D /></Suspense>}
            <aside className={panel ? '' : 'shut'}>
              <button className="collapse" aria-expanded={panel} onClick={() => setPanel(!panel)}>{panel ? 'Hide ›' : '‹ Panel'}</button>
              {panel && <SidePanel />}
            </aside>
          </>
        ) : view === 'fittings' ? <Fittings /> : view === 'materials' ? <Materials /> : <Help />}
      </main>
      <BottomBar />
    </div>
  );
}
