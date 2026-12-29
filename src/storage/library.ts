/* The list of projects: recent ones, the folder's files, uploads, rename and duplicate. */
import { readProject, writeProject } from '../core/schema';
import { newId, type Project } from '../core/types';
import { allRecords, getRecord, putRecord, type Record_ } from './db';
import { readBackup, readFile, reconcile, type Folder } from './folder';

const recordOf = (p: Project, extra: Partial<Record_> = {}): Record_ => ({
  id: p.id, name: p.name, modified: p.modified, length: p.settings.length, width: p.settings.width, text: writeProject(p), ...extra,
});
const copyOf = (p: Project, suffix: string): Project => ({ ...p, id: newId(), name: `${p.name} ${suffix}`, modified: new Date().toISOString() });

export const recent = async () => (await allRecords()).filter((r) => !r.hidden).sort((a, b) => b.modified.localeCompare(a.modified));

export interface Opened { project: Project; note: string }

/** An uploaded or dropped file. Never silently replaces a different copy already in this browser. */
export async function importText(text: string, fileName: string): Promise<Opened> {
  let p = readProject(text, fileName.replace(/\.[^.]+$/, ''));
  const old = await getRecord(p.id);
  let note = '';
  if (old && old.text !== writeProject(p)) {
    p = copyOf(p, '(uploaded)');
    note = 'This browser already had a different version of this project, so the upload was opened as a separate copy.';
  }
  await putRecord(old && !note ? { ...old, hidden: false } : recordOf(p));
  return { project: p, note };
}

/** A file in the connected folder. */
export async function openFromFolder(dir: Folder, fileName: string): Promise<Opened> {
  const text = await readFile(dir, fileName);
  if (text === null) throw new Error(`"${fileName}" is no longer in the folder.`);
  let p = readProject(text, fileName.replace(/\.[^.]+$/, ''));
  const old = await getRecord(p.id);
  /* a second file with the same project inside (copied in the folder, or by a sync program) */
  if (old?.fileName && old.fileName !== fileName && (await readFile(dir, old.fileName)) !== null) {
    p = copyOf(p, '(copy)');
    await putRecord(recordOf(p, { fileName, baseName: p.name, synced: text }));
    return { project: p, note: `"${fileName}" holds a copy of another project, so it was opened separately.` };
  }
  const which = reconcile(old, text);
  if (which === 'browser' || which === 'same') {
    await putRecord({ ...old!, fileName, baseName: old!.baseName ?? p.name, synced: text, hidden: false });
    return { project: readProject(old!.text), note: which === 'browser' ? 'This browser had newer changes than the folder. They are open now and will be saved to the folder.' : '' };
  }
  let note = '';
  if (which === 'both') {
    const mine = copyOf(readProject(old!.text), '(browser copy)');
    await putRecord(recordOf(mine));
    note = `Both this browser and the folder file had changes. The folder's version is open; yours is kept in Recent projects as "${mine.name}".`;
  }
  await putRecord(recordOf(p, { fileName, baseName: p.name, synced: text }));
  return { project: p, note };
}

async function edit(id: string, fn: (r: Record_) => Record_ | null) {
  const r = await getRecord(id);
  const next = r && fn(r);
  if (next) await putRecord(next);
}
export const rename = (id: string, name: string) =>
  edit(id, (r) => recordOf({ ...readProject(r.text), name, modified: new Date().toISOString() }, { fileName: r.fileName, baseName: r.baseName, synced: r.synced }));
export const duplicate = async (id: string) => {
  const r = await getRecord(id);
  if (r) await putRecord(recordOf(copyOf(readProject(r.text), '(copy)')));
};
/** Takes it off the list only. Files in the folder are never deleted. */
export const removeFromList = (id: string) => edit(id, (r) => ({ ...r, hidden: true }));

/** A backup opened as its own separate project, so nothing that exists now changes. */
export async function openBackupCopy(dir: Folder, file: string): Promise<Opened> {
  const old = readProject(await readBackup(dir, file));
  const p = copyOf(old, '(restored)');
  await putRecord(recordOf(p));
  return { project: p, note: `This is a separate copy taken from a backup. "${old.name}" was not changed.` };
}
