import { useEffect, useMemo, useRef, useState } from 'react';
import { DUST_SAFETY } from '../core/safety';
import { exampleDustShop, exampleShop } from '../core/sample';
import { readProject } from '../core/schema';
import type { Record_ } from '../storage/db';
import { listFiles } from '../storage/folder';
import { duplicate, importText, openFromFolder, recent, removeFromList, rename, type Opened } from '../storage/library';
import { saver, useStore } from '../state/store';
import { folderSupported, pickFolder } from './files';
import { Screen } from './Header';
import { InstallNote } from './install';

export const go = (o: Opened) => {
  if (o.note) sessionStorage.setItem('note', o.note);
  location.hash = `#/p/${o.project.id}`;
};

function Thumb({ text }: { text: string }) {
  try {
    const p = readProject(text), s = p.settings, m = Math.max(s.length, s.width) / 60;
    return (
      <svg className="thumb" viewBox={`${-m} ${-m} ${s.length + 2 * m} ${s.width + 2 * m}`} aria-hidden="true">
        <rect width={s.length} height={s.width} fill="var(--sheet)" stroke="var(--ink)" strokeWidth={m} />
        {p.rooms.map((r) => <rect key={r.id} x={r.x} y={r.y} width={r.w} height={r.h} fill="var(--soft)" stroke="var(--mut)" strokeWidth={m / 2} />)}
        {p.ducts.map((d) => <path key={d.id} d={`M${d.x1} ${d.y1}L${d.x2} ${d.y2}`} stroke="var(--duct)" strokeWidth={m * 1.8} />)}
      </svg>
    );
  } catch { return <span className="thumb" />; }
}

export type System = 'air' | 'dust';
export const SYSTEM_NAME: Record<System, string> = { air: 'Makeup air', dust: 'Dust collection' };
export const systemOf = (p: { settings: { system?: 'dust' } }): System => (p.settings.system === 'dust' ? 'dust' : 'air');
const isDust = (text: string) => { try { return systemOf(readProject(text)) === 'dust'; } catch { return false; } };

/** The landing page: pick which of the two you are designing. */
export function Landing() {
  return (
    <Screen home className="landing">
      <h2>What are you designing?</h2>
      <div className="choices">
        <a className="big go" href="#/air">Makeup air system</a>
        <a className="big go" href="#/dust">Dust collection system</a>
      </div>
      <p className="mut">Makeup air blows fresh air into a building. Dust collection is the vacuum system that pulls chips and dust from wood shop machines. Each keeps its own projects.</p>
      <InstallNote />
    </Screen>
  );
}

export function Home({ system }: { system: System }) {
  const { status } = useStore();
  const [list, setList] = useState<Record_[]>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const refresh = () => recent().then(setList).catch(() => setError('This browser is blocking storage, so recent projects cannot be shown.'));
  const attempt = async (fn: () => Promise<unknown>) => { setError(''); try { await fn(); } catch (e) { setError((e as Error).message); } };
  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    const dir = saver.connected;
    if (!dir) return setFiles([]);
    listFiles(dir).then(setFiles).catch((e) => setError('The folder cannot be read: ' + e.message));
  }, [status.folderName, status.needsReconnect]);

  const upload = (f: File | undefined) => f && attempt(async () => go(await importText(await f.text(), f.name)));
  const example = (fresh = false) => attempt(async () => {
    const p = system === 'dust' ? exampleDustShop() : exampleShop();
    const had = !fresh && mine.find((r) => r.name === p.name);
    if (had) { location.hash = `#/p/${had.id}`; return; }
    go(await importText(JSON.stringify(p), `${p.name}.ductworx`));
  });

  const exampleName = useMemo(() => (system === 'dust' ? exampleDustShop() : exampleShop()).name, [system]);
  const mine = list.filter((r) => isDust(r.text) === (system === 'dust'));
  return (
    <Screen
      home
      className={over ? 'over' : ''}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files[0]); }}
    >
      {error && <p className="banner" role="alert">{error}</p>}
      <p><a href="#/">‹ Makeup air or dust collection</a></p>
      <h2>{SYSTEM_NAME[system]}</h2>
      {system === 'dust' && <p className="mut">{DUST_SAFETY}</p>}
      <div className="choices">
        <a className="big go" href={'#/new/' + system}>New project</a>
        <button className="big" onClick={() => picker.current!.click()}>Open existing project</button>
        <input ref={picker} type="file" accept=".ductworx,.json" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <p className="mut">To upload a project, use Open existing project or drop the file anywhere on this page.{' '}<button className="link" onClick={() => example()}>Try the example shop</button>{mine.some((r) => r.name === exampleName) && <>{' '}<button className="link" onClick={() => example(true)}>(start a fresh copy)</button></>}</p>

      <InstallNote />

      <section aria-labelledby="folder-h">
        <h2 id="folder-h">Project folder</h2>
        {!folderSupported() ? (
          <p>This browser cannot save into a folder (only Chrome and Edge can). Use Export to download project files and Open existing project to load them.</p>
        ) : !status.folderName ? (
          <p><button onClick={() => attempt(async () => { const f = await pickFolder(); if (f) await saver.connect(f); })}>Connect a folder</button> <span className="mut">Projects then save there as real files.</span></p>
        ) : (
          <>
            <p className="row">
              <span><b>{status.folderName}</b> {status.needsReconnect ? 'needs permission again' : 'connected'}</span>
              {status.needsReconnect && <button className="go" onClick={() => attempt(() => saver.reconnect())}>Reconnect folder</button>}
              <button onClick={() => attempt(() => saver.disconnect())}>Disconnect</button>
              <a className="button" href="#/backups">Restore a backup</a>
            </p>
            <ul className="files">
              {files.map((f) => <li key={f}><button onClick={() => attempt(async () => go(await openFromFolder(saver.connected!, f)))}>{f}</button></li>)}
              {!status.needsReconnect && !files.length && <li className="mut">No project files in this folder yet.</li>}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="recent-h">
        <h2 id="recent-h">Recent projects</h2>
        {!mine.length && <p className="mut">Nothing yet. Projects you open or create in this browser show up here.</p>}
        <ul className="recent">
          {mine.map((r) => (
            <li key={r.id}>
              <a href={`#/p/${r.id}`} tabIndex={-1} aria-hidden="true"><Thumb text={r.text} /></a>
              <div>
                {renaming?.id === r.id ? (
                  <form onSubmit={(e) => { e.preventDefault(); const n = renaming.name.trim(); setRenaming(null); if (n) void attempt(async () => { await rename(r.id, n); await refresh(); }); }}>
                    <label className="field">New name<input autoFocus value={renaming.name} onChange={(e) => setRenaming({ id: r.id, name: e.target.value })} /></label>
                    <button type="submit">Save name</button> <button type="button" onClick={() => setRenaming(null)}>Cancel</button>
                  </form>
                ) : <a className="title" href={`#/p/${r.id}`}>{r.name}</a>}
                <span className="mut">Changed {new Date(r.modified).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' })} · {r.length} × {r.width} ft</span>
                <span className="row">
                  <a className="button" href={`#/p/${r.id}`}>Open</a>
                  <button onClick={() => setRenaming({ id: r.id, name: r.name })}>Rename</button>
                  <button onClick={() => attempt(async () => { await duplicate(r.id); await refresh(); })}>Duplicate</button>
                  <button title="Folder files are not deleted" onClick={() => {
                    const kept = r.fileName ? `Its file "${r.fileName}" stays in the folder.` : 'This browser may hold the only copy. Unless you have downloaded its file, you will not be able to open it again from this page.';
                    if (confirm(`Take "${r.name}" off the list?\n\n${kept}`)) void attempt(async () => { await removeFromList(r.id); await refresh(); });
                  }}>Remove from list</button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </Screen>
  );
}
