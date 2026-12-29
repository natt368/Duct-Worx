/* Real files in a folder the user picked (File System Access API: Chrome and Edge). */
import { readProject } from '../core/schema';
import { safeName } from '../core/format';

export const EXT = '.ductworx';
export const BACKUPS = 'DUCT WORX backups';
const KEEP = 10;

export interface FileHandle {
  getFile(): Promise<{ text(): Promise<string>; lastModified: number }>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void>; abort?(): Promise<void> }>;
}
export interface Folder {
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandle>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<Folder>;
  removeEntry(name: string): Promise<void>;
  keys(): AsyncIterable<string>;
  queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
}

export async function readFile(dir: Folder, name: string): Promise<string | null> {
  try {
    return await (await (await dir.getFileHandle(name)).getFile()).text();
  } catch (e) {
    if ((e as DOMException).name === 'NotFoundError') return null;
    throw e;
  }
}

/** Writes, closes, reads back and checks. The old file stays whole unless close succeeds. */
async function writeFile(dir: Folder, name: string, text: string): Promise<void> {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  try {
    await w.write(text);
    await w.close();
  } catch (e) {
    await w.abort?.().catch(() => {});
    throw e;
  }
  const back = await readFile(dir, name);
  if (back !== text) throw new Error('The file did not read back the same after saving.');
  readProject(back);
}

export async function listFiles(dir: Folder): Promise<string[]> {
  const out: string[] = [];
  for await (const n of dir.keys()) if (n.toLowerCase().endsWith(EXT)) out.push(n);
  return out.sort((a, b) => a.localeCompare(b));
}

/** "Name.ductworx", or "Name (2).ductworx" if that is taken. */
export async function freeName(dir: Folder, projectName: string): Promise<string> {
  const base = safeName(projectName);
  for (let i = 1; ; i++) {
    const n = base + (i > 1 ? ` (${i})` : '') + EXT;
    if ((await readFile(dir, n)) === null) return n;
  }
}

/** Copies what is about to be replaced into the backups folder and keeps the last 10 of each project. */
export async function backup(dir: Folder, id: string, fileName: string, text: string, now = new Date()): Promise<void> {
  const b = await dir.getDirectoryHandle(BACKUPS, { create: true });
  const tag = `[${id.slice(0, 8)}]`;
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const name = `${tag} ${stamp} ${fileName}`;
  const w = await (await b.getFileHandle(name, { create: true })).createWritable();
  await w.write(text);
  await w.close();
  const mine: string[] = [];
  for await (const n of b.keys()) if (n.startsWith(tag)) mine.push(n);
  for (const old of mine.sort().slice(0, -KEEP)) await b.removeEntry(old);
}

export type WriteResult = 'written' | 'unchanged' | 'conflict';

/**
 * Saves text to a file, never overwriting a change we have not seen.
 * `expected` is what the file held when we last read or wrote it (undefined = we expect no file).
 */
export async function saveFile(dir: Folder, fileName: string, text: string, expected: string | undefined, keepBackup: { id: string } | null): Promise<WriteResult> {
  const current = await readFile(dir, fileName);
  if (current === text) return 'unchanged';
  if (current !== null && current !== expected) return 'conflict';
  if (current !== null && keepBackup) await backup(dir, keepBackup.id, fileName, current);
  await writeFile(dir, fileName, text);
  return 'written';
}

export type Reconcile = 'file' | 'browser' | 'same' | 'both';
/** Which copy is newer when a folder file is opened and this browser also has the project? */
export function reconcile(rec: { text: string; synced?: string } | undefined, fileText: string): Reconcile {
  if (!rec) return 'file';
  if (rec.text === fileText) return 'same';
  if (rec.synced === fileText) return 'browser';
  if (rec.synced === rec.text) return 'file';
  return 'both';
}

export function explain(e: unknown): string {
  const n = (e as DOMException)?.name;
  if (n === 'QuotaExceededError') return 'The disk is full. Free some space, then press Save.';
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Permission to use the folder was refused. Press Reconnect folder.';
  if (n === 'NotFoundError') return 'The connected folder cannot be found. It may have been moved or renamed. Connect it again.';
  if (n === 'NoModificationAllowedError') return 'The file is open or locked by another program.';
  return 'Saving failed: ' + ((e as Error)?.message || 'unknown reason');
}

export interface Backup { file: string; id: string; when: string; project: string }
const BACKUP_NAME = /^\[([^\]]{1,8})\] (\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z (.+)\.ductworx$/i;

/** The kept earlier versions, newest first. */
export async function listBackups(dir: Folder): Promise<Backup[]> {
  let b: Folder;
  try { b = await dir.getDirectoryHandle(BACKUPS); }
  catch (e) { if ((e as DOMException).name === 'NotFoundError') return []; throw e; }
  const out: Backup[] = [];
  for await (const file of b.keys()) {
    const m = file.match(BACKUP_NAME);
    if (m) out.push({ file, id: m[1], when: `${m[2]}T${m[3]}:${m[4]}:${m[5]}.${m[6]}Z`, project: m[7] });
  }
  return out.sort((x, y) => y.when.localeCompare(x.when));
}

export async function readBackup(dir: Folder, file: string): Promise<string> {
  const text = await readFile(await dir.getDirectoryHandle(BACKUPS), file);
  if (text === null) throw new Error('That backup is no longer in the folder.');
  return text;
}
