import { useEffect, useState } from 'react';
import { readProject } from '../core/schema';
import { getRecord } from '../storage/db';
import { openFromFolder } from '../storage/library';
import { saver, useStore } from '../state/store';
import { Help } from './Help';
import { Home } from './Home';
import { NewProject } from './NewProject';
import { Workspace } from './Workspace';

const parse = () => location.hash.replace(/^#\/?/, '').split('/');

/** Holds a lock while a project is open, so two tabs do not quietly undo each other. */
function takeLock(id: string): Promise<(() => void) | null> {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((ok) => {
    void navigator.locks.request('ductworx-' + id, { ifAvailable: true }, (lock) => {
      if (!lock) { ok(null); return; }
      return new Promise<void>((release) => ok(release));
    });
  });
}

export function App() {
  const [route, setRoute] = useState(parse);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const change = () => setRoute(parse());
    addEventListener('hashchange', change);
    void saver.restoreFolder().finally(() => setReady(true));
    /* leaving a box records what was typed in it */
    const settle = () => (document.activeElement as HTMLElement | null)?.blur?.();
    const flush = () => { if (document.visibilityState === 'hidden') { settle(); void saver.flush(); } };
    const warn = (e: BeforeUnloadEvent) => { settle(); if (saver.unsafeToClose()) { void saver.flush(); e.preventDefault(); e.returnValue = ''; } };
    document.addEventListener('visibilitychange', flush);
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('hashchange', change); document.removeEventListener('visibilitychange', flush); removeEventListener('beforeunload', warn); };
  }, []);
  const [page, id, view] = route;
  if (!ready) return <p className="home">Opening…</p>;
  if (page === 'new') return <NewProject />;
  if (page === 'help') return <div className="home"><header><h1>DUCT WORX</h1><a href="#/">‹ Projects</a></header><Help /></div>;
  if (page === 'p' && id) return <Project key={id} id={id} view={view || 'plan'} />;
  return <Home />;
}

function Project({ id, view }: { id: string; view: string }) {
  const [state, setState] = useState<'loading' | 'open' | 'busy' | { error: string }>('loading');
  const [anyway, setAnyway] = useState(false);
  useEffect(() => {
    let gone = false, release: (() => void) | null = null;
    void (async () => {
      release = await takeLock(id);
      if (gone) return release?.();
      if (!release && !anyway) return setState('busy');
      try {
        const rec = await getRecord(id);
        if (!rec) throw new Error('This project is not in this browser. Open its file from the projects page.');
        let project = readProject(rec.text);
        const dir = saver.connected;
        /* if the folder file moved on since last time, take it (or keep both) before editing */
        if (dir && rec.fileName) {
          try {
            const o = await openFromFolder(dir, rec.fileName);
            if (o.project.id !== id) { location.hash = `#/p/${o.project.id}`; return; }
            project = o.project;
            if (o.note) sessionStorage.setItem('note', o.note);
          } catch { /* the file is gone or unreadable: the browser copy opens, and saving reports the trouble */ }
        }
        if (gone) return;
        useStore.getState().load(project);
        await saver.open(project);
        const note = sessionStorage.getItem('note');
        if (note) { sessionStorage.removeItem('note'); useStore.setState({ status: { ...saver.status, message: saver.status.message || note } }); }
        if (!gone) setState('open');
      } catch (e) {
        setState({ error: (e as Error).message });
      }
    })();
    return () => { gone = true; release?.(); void saver.close(); };
  }, [id, anyway]);

  if (state === 'open') return <Workspace view={view} />;
  if (state === 'loading') return <p className="home">Opening…</p>;
  return (
    <div className="home">
      <header><h1>DUCT WORX</h1><a href="#/">‹ Projects</a></header>
      {state === 'busy' ? (
        <>
          <p className="banner" role="alert">This project is already open in another tab. Changing it in two places can lose work.</p>
          <button onClick={() => { setState('loading'); setAnyway(true); }}>Open here anyway</button>
        </>
      ) : <p className="banner" role="alert">{state.error}</p>}
    </div>
  );
}
