/* Earlier versions kept in the connected folder, and the way back to one. */
import { useEffect, useState } from 'react';
import { readProject } from '../core/schema';
import { listBackups, readBackup, type Backup } from '../storage/folder';
import { openBackupCopy } from '../storage/library';
import { saver, useStore } from '../state/store';
import { folderSupported } from './files';

const when = (iso: string) => new Date(iso).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'medium' });
interface Row extends Backup { about: string }

/** Inside a project it lists that project's backups; on its own page, everyone's. */
export function Backups({ inProject = false }: { inProject?: boolean }) {
  const project = useStore((s) => s.project);
  const status = useStore((s) => s.status);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [said, setSaid] = useState('');
  const [seen, setSeen] = useState(0);
  const only = inProject ? project!.id.slice(0, 8) : null;

  useEffect(() => {
    const dir = saver.connected;
    let gone = false;
    if (!dir) return setRows(null);
    void (async () => {
      try {
        const list = (await listBackups(dir)).filter((b) => !only || b.id === only);
        const out: Row[] = [];
        for (const b of list) {
          let about: string;
          try {
            const p = readProject(await readBackup(dir, b.file));
            about = `${p.settings.length} × ${p.settings.width} ft, ${p.ducts.length} duct runs, ${p.items.filter((i) => i.type === 'out').length} ${p.settings.system === 'dust' ? 'machines' : 'outlets'}`;
          } catch { about = 'Damaged: cannot be opened'; }
          out.push({ ...b, about });
        }
        if (!gone) setRows(out);
      } catch (e) {
        if (!gone) setSaid('The backups cannot be read: ' + (e as Error).message);
      }
    })();
    return () => { gone = true; };
  }, [status.folderName, status.needsReconnect, only, seen]);

  const attempt = async (fn: () => Promise<void>) => { setSaid(''); try { await fn(); } catch (e) { setSaid((e as Error).message); } };

  /* what is there now is written and backed up first, so restoring can itself be undone */
  const restore = (b: Row) => attempt(async () => {
    const dir = saver.connected!;
    const old = readProject(await readBackup(dir, b.file));
    await saver.flush(true);
    if (saver.status.conflict) throw new Error('The file in the folder was changed somewhere else. Choose what to do about that first.');
    if (saver.status.state !== 'folder') throw new Error('What you have now could not be saved to the folder, so nothing was restored. ' + saver.status.message);
    useStore.getState().commit({ ...old, id: project!.id });
    await saver.flush(true);
    setSaid(`Restored the version from ${when(b.when)}. Undo, at the top, brings back what you had.`);
    setSeen((n) => n + 1);
  });
  const copy = (b: Row) => attempt(async () => {
    const o = await openBackupCopy(saver.connected!, b.file);
    sessionStorage.setItem('note', o.note);
    location.hash = `#/p/${o.project.id}`;
  });

  return (
    <div className="backups">
      <h1>Backups</h1>
      {!folderSupported() ? (
        <p>Backups are kept in a connected folder, which only Chrome and Edge can do. In this browser, download the project file now and then to keep earlier versions.</p>
      ) : !status.folderName ? (
        <p>Backups are kept in a connected folder. <a href="#/">Connect one on the projects page</a> and earlier versions are saved from then on.</p>
      ) : status.needsReconnect ? (
        <p>The folder "{status.folderName}" needs your permission again. <button onClick={() => attempt(async () => { await saver.reconnect(); })}>Reconnect folder</button></p>
      ) : (
        <>
          <p className="mut">The last 10 versions of each project, from "DUCT WORX backups" in {status.folderName}. A version is kept when you press Save, and every 10 minutes while you work.</p>
          {rows === null && !said && <p>Reading the backups…</p>}
          {rows?.length === 0 && <p>No backups yet{inProject ? ' for this project' : ''}. The first is made when a saved file is changed.</p>}
          {!!rows?.length && (
            <ul className="files">
              {rows.map((b) => (
                <li key={b.file}>
                  <div><b>{when(b.when)}</b>{!inProject && ' · ' + b.project}<span className="mut"> {b.about}</span></div>
                  <span className="row">
                    {inProject && <button onClick={() => restore(b)}>Restore</button>}
                    <button onClick={() => copy(b)}>Open as a copy</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {said && <p className="banner info" role="status">{said}</p>}
      {inProject && <p><a className="button" href={`#/p/${project!.id}`}>Back to the plan</a></p>}
    </div>
  );
}
