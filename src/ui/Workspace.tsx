import { useEffect, useState } from 'react';
import { remove } from '../core/edit';
import { TEST_PIECE } from '../core/safety';
import { STATE_TEXT } from '../storage/saver';
import { saver, useStore, type Tool } from '../state/store';
import { Backups } from './Backups';
import { BottomBar } from './BottomBar';
import { allDxf, jobPdf, exportWarnings, materialsCsv, materialsPdf, projectFile, sheetsDxf } from './exports';
import { Field } from './Field';
import { Fittings } from './Fittings';
import { Header } from './Header';
import { Help } from './Help';
import { Icon } from './Icon';
import { Materials } from './Materials';
import { Plan } from './Plan';
import { SidePanel, selectedName } from './SidePanel';
import { Solid3D } from './Solid3D';
import { useDismiss } from './useDismiss';

const TOOLS: [Exclude<Tool, 'scale' | 'bin'>, string, string?][] = [
  ['select', 'Select', 'V'], ['room', 'Room', 'R'], ['opening', 'Door, window, louver, floor hole'], ['duct', 'Duct', 'D'], ['connect', 'Connect', 'C'],
  ['out', 'Outlet', 'O'], ['unit', 'Makeup unit'], ['fan', 'Exhaust fan'], ['damper', 'Fire damper'], ['fit', 'Insert'], ['measure', 'Measure', 'M'],
];
/* a few more words in the pop-up where the name alone says too little */
const MORE: Partial<Record<Tool, string>> = { connect: ': join two ducts', fit: ': put a fitting made on the Fittings page on the plan' };

const DUST_LABEL: Partial<Record<Tool, string>> = { out: 'Machine', unit: 'Collector' };

/* everything is drawn in 2D or 3D; only measuring needs the flat plan */
const pickTool = (tool: Tool) => useStore.setState({ tool, ...(tool !== 'select' && { sel: null }), ...(tool === 'measure' && { mode: '2d' as const }), ...(tool !== 'fit' && { placeFit: null }), ...(tool !== 'bin' && { binFor: null }) });

export function Workspace({ view }: { view: string }) {
  const project = useStore((s) => s.project)!;
  const dust = project.settings.system === 'dust';
  const { tool, status, past, future, mode, sel } = useStore();
  /* the plan starts with its panel open where there is room; the other pages start without it */
  const [planPanel, setPlanPanel] = useState(() => innerWidth > 900);
  const [pagePanel, setPagePanel] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuBox = useDismiss<HTMLDivElement>(menu, () => setMenu(false));
  const [full, setFull] = useState(false);
  const [note, setNote] = useState('');
  const { commit, undo, redo } = useStore.getState();
  const plan = view === 'plan';
  const chosen = plan ? selectedName(project, sel) : null;
  const panel = plan ? planPanel : pagePanel, setPanel = plan ? setPlanPanel : setPagePanel;
  const showingSettings = panel && !chosen;
  const settings = () => {
    if (showingSettings) { document.querySelector('.mid > aside')?.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (plan) useStore.setState({ sel: null });
    setPanel(true);
  };

  /* picking Put a fitting opens the panel with the fittings to choose from */
  useEffect(() => { if (plan && tool === 'fit') setPlanPanel(true); }, [plan, tool]);
  useEffect(() => { document.title = `${project.name} - DUCT WORX`; return () => { document.title = 'DUCT WORX'; }; }, [project.name]);
  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  const save = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    void saver.flush(true).then(() => { if (!saver.connected) setCareful(false), setNote('Kept in this browser. To keep a file too, use Export, then Project file.'); });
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
      const onDrawing = (e.target as HTMLElement).classList.contains('plan');
      /* step through the things on the plan without a mouse */
      if (onDrawing && (k === '.' || k === ',')) {
        e.preventDefault();
        const { sel, project: p } = useStore.getState();
        const all = ([['duct', p!.ducts], ['item', p!.items], ['room', p!.rooms], ['opening', p!.openings]] as const).flatMap(([kind, list]) => list.map((o) => ({ kind, id: o.id })));
        if (!all.length) return;
        const at = all.findIndex((o) => o.kind === sel?.kind && o.id === sel?.id);
        useStore.setState({ tool: 'select', sel: all[at < 0 ? (k === '.' ? 0 : all.length - 1) : (at + (k === '.' ? 1 : all.length - 1)) % all.length] });
        return;
      }
      if (onDrawing && k === 'enter' && useStore.getState().sel) {
        e.preventDefault();
        setPanel(true);
        requestAnimationFrame(() => document.querySelector<HTMLElement>('aside input, aside select')?.focus());
        return;
      }
      /* Tab is used for 2D/3D here, so Esc with nothing left to clear is the way out of the drawing */
      if (onDrawing && k === 'escape' && !useStore.getState().sel && useStore.getState().tool === 'select') {
        document.querySelector<HTMLElement>('aside button, aside input, .tools button')?.focus();
        return;
      }
      const t = TOOLS.find((x) => x[2]?.toLowerCase() === k);
      if (t) { pickTool(t[0]); return; }
      const { sel, project: p } = useStore.getState();
      if ((k === 'delete' || k === 'backspace') && sel && sel.kind !== 'fitting') { e.preventDefault(); commit(remove(p!, sel)); useStore.setState({ sel: null }); }
      else if (k === 'escape') useStore.setState({ sel: null, tool: 'select', placeFit: null, binFor: null });
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [plan]);

  const [careful, setCareful] = useState(false);
  const exporting = (fn: () => string, kind?: Parameters<typeof exportWarnings>[1]) => {
    setMenu(false);
    try {
      const done = `${fn()} is in your downloads.`, warn = kind ? exportWarnings(project, kind) : '';
      setCareful(!!warn);
      setNote(warn ? `${done} ${warn}` : done);
    } catch (e) { setCareful(true); setNote((e as Error).message); }
  };
  const link = (to: string, label: string) => <a href={`#/p/${project.id}${to && '/' + to}`} aria-current={view === (to || 'plan') ? 'page' : undefined}>{label}</a>;

  return (
    <div className="work">
      <Header
        back={dust ? '#/dust' : '#/air'}
        help={`#/p/${project.id}/help`} onHelp={view === 'help'}
        actions={
          <>
            <button className="act" onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
            <button className="act" onClick={redo} disabled={!future.length} aria-label="Redo" title="Redo (Ctrl+Y)"><Icon name="redo" /></button>
            <button className="act" onClick={save} aria-label="Save" title="Save (Ctrl+S)"><Icon name="save" /><span className="lbl">Save</span></button>
            <div className="menu" ref={menuBox}>
              <button className="act" aria-expanded={menu} aria-label="Export" title="Export files" onClick={() => setMenu(!menu)}><Icon name="export" /><span className="lbl">Export</span></button>
              {menu && (
                <div className="drop">
                  <button onClick={() => exporting(() => projectFile(project))}>Project file (.ductworx)</button>
                  <button onClick={() => exporting(() => jobPdf(project), 'pdf')}>Job drawings (PDF)</button>
                  <button onClick={() => exporting(() => allDxf(project), 'patterns')}>All fitting patterns (DXF)</button>
                  <button onClick={() => exporting(() => sheetsDxf(project), 'sheets')}>Sheet layouts (DXF)</button>
                  <button onClick={() => exporting(() => materialsPdf(project), 'list')}>Material list (PDF)</button>
                  <button onClick={() => exporting(() => materialsCsv(project), 'list')}>Material list (CSV)</button>
                  <p className="mut">{TEST_PIECE}</p>
                </div>
              )}
            </div>
            <button className="act" aria-expanded={showingSettings} aria-label="Settings" title="Job settings: building, duct rules, sheet metal" onClick={settings}><Icon name="settings" /><span className="lbl">Settings</span></button>
          </>
        }
        below={
          <div className="bar tabs">
            <nav aria-label="Views">{link('', 'Plan')}{link('fittings', 'Fittings')}{link('materials', 'Materials')}</nav>
            <span className="seg" role="group" aria-label="Plan in 2D or 3D">
              {(['2d', '3d'] as const).map((m) => (
                <button key={m} aria-pressed={plan && mode === m} title={`See the plan in ${m.toUpperCase()} (Tab, while the drawing has focus)`}
                  onClick={() => { useStore.setState({ mode: m }); if (!plan) location.hash = `#/p/${project.id}`; }}>{m.toUpperCase()}</button>
              ))}
            </span>
            {document.fullscreenEnabled && (
              <button className="act wide-only" aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} onClick={() => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen())}><Icon name="full" /><span className="lbl">{full ? 'Exit full screen' : 'Full screen'}</span></button>
            )}
          </div>
        }
      >
        <div className="name"><Field label="Project name" value={project.name} check={(v) => (v.trim() ? null : 'A name is needed')} onCommit={(v) => commit({ ...useStore.getState().project!, name: v.trim() })} /></div>
        <span className={'status ' + status.state} role="status" data-testid="status">{STATE_TEXT[status.state]}</span>
      </Header>
      {status.conflict && (
        <div className="banner" role="alert">
          <span>{status.message} Your changes are kept in this browser; the file has not been touched.</span>
          <button className="go" onClick={() => void saver.keepBoth()}>Keep both</button>
        </div>
      )}
      {!status.conflict && (status.message || status.needsReconnect) && (
        <div className="banner" role="alert">
          <span>{status.message || `The folder "${status.folderName}" needs your permission again.`}</span>
          {status.needsReconnect && <button className="go" onClick={() => void saver.reconnect()}>Reconnect folder</button>}
          {status.message && <button onClick={() => saver.dismiss()}>Close</button>}
        </div>
      )}
      {note && (
        <div className={'banner' + (careful ? '' : ' info')} role="status">
          <span>{note}</span>
          <button onClick={() => setNote('')}>Close</button>
        </div>
      )}
      <main className="mid">
        {plan ? (
          <>
            <div className={'tools' + (mode === '3d' ? ' in3d' : '')} role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
              {TOOLS.map(([t, name, k]) => { const label = (dust && DUST_LABEL[t]) || name; return (
                <button key={t} aria-pressed={tool === t} aria-label={label} title={label + (MORE[t] ?? '') + (k ? ` (key ${k})` : '') + (mode === '3d' && t === 'measure' ? '. Goes to 2D to measure.' : '')} onClick={() => pickTool(t)}>
                  <Icon name={t} /><span className="lbl">{label}</span>
                </button>
              ); })}
            </div>
            {/* one box for both drawings, so it keeps the focus when Tab switches them */}
            <div className="plan" tabIndex={0} aria-label="Drawing">
              {mode === '2d' ? <Plan key={project.id} /> : <Solid3D />}
              {!panel && chosen && <button className="edit" onClick={() => setPanel(true)}>Change this {chosen}</button>}
            </div>
          </>
        ) : view === 'fittings' ? <Fittings onSettings={() => setPanel(true)} /> : view === 'materials' ? <Materials onSettings={() => setPanel(true)} /> : view === 'backups' ? <div className="page"><Backups inProject /></div> : <div className="page"><Help /></div>}
        {panel && <aside aria-label="Details"><SidePanel selection={plan} onClose={() => setPanel(false)} /></aside>}
      </main>
      <BottomBar />
    </div>
  );
}
