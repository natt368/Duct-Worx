/* The one place saving happens, so cloud storage can be added later without rebuilding the app. */
import { safeName } from '../core/format';
import { writeProject } from '../core/schema';
import type { Project } from '../core/types';
import { deleteValue, getRecord, getValue, putRecord, setValue, type Record_ } from './db';
import { EXT, explain, freeName, readFile, saveFile, type Folder } from './folder';

export type SaveState = 'folder' | 'browser' | 'none' | 'saving';
export interface Status {
  state: SaveState;
  message: string;
  /** set when the file in the folder was changed somewhere else */
  conflict: string | null;
  folderName: string | null;
  needsReconnect: boolean;
}
export const STATE_TEXT: Record<SaveState, string> = { folder: 'Saved to folder', browser: 'Saved in this browser only', none: 'Not saved', saving: 'Saving…' };

const BACKUP_EVERY = 10 * 60 * 1000;

export class Saver {
  status: Status = { state: 'browser', message: '', conflict: null, folderName: null, needsReconnect: false };
  private folder: Folder | null = null;
  private latest: Project | null = null;
  private browserText = '';
  private folderText = '';
  private queue: Promise<unknown> = Promise.resolve();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private backedUp = new Map<string, number>();
  private listeners = new Set<(s: Status) => void>();

  subscribe(fn: (s: Status) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private set(p: Partial<Status>) { this.status = { ...this.status, ...p }; this.listeners.forEach((f) => f(this.status)); }
  private chain<T>(fn: () => Promise<T>): Promise<T> {
    const r = this.queue.then(fn, fn);
    this.queue = r.catch(() => {});
    return r;
  }

  get connected(): Folder | null { return this.status.needsReconnect ? null : this.folder; }

  /** Picks up the folder chosen on an earlier visit. Never asks for permission here. */
  async restoreFolder(): Promise<void> {
    try {
      const f = await getValue<Folder>('folder');
      if (!f) return;
      this.folder = f;
      const p = f.queryPermission ? await f.queryPermission({ mode: 'readwrite' }) : 'granted';
      this.set({ folderName: f.name, needsReconnect: p !== 'granted' });
    } catch (e) {
      this.set({ message: explain(e) });
    }
  }
  async connect(f: Folder): Promise<void> {
    this.folder = f;
    this.folderText = '';
    this.set({ folderName: f.name, needsReconnect: false, message: '' });
    try { await setValue('folder', f); } catch { this.set({ message: 'The folder is connected for now, but this browser cannot remember it.' }); }
    if (this.latest) await this.flush();
  }
  /** Must be called from a click. */
  async reconnect(): Promise<boolean> {
    if (!this.folder) return false;
    const p = this.folder.requestPermission ? await this.folder.requestPermission({ mode: 'readwrite' }) : 'granted';
    if (p !== 'granted') { this.set({ message: 'Permission was not given. Your work is still saved in this browser.' }); return false; }
    this.set({ needsReconnect: false, message: '' });
    if (this.latest) await this.flush();
    return true;
  }
  async disconnect(): Promise<void> {
    this.folder = null;
    this.folderText = '';
    this.set({ folderName: null, needsReconnect: false, conflict: null, message: '', state: this.latest ? 'browser' : this.status.state });
    await deleteValue('folder').catch(() => {});
  }

  /** Start watching a project that was just opened. */
  async open(p: Project): Promise<void> {
    this.stop();
    this.latest = p;
    this.browserText = this.folderText = '';
    this.set({ conflict: null, message: '', state: 'saving' });
    await this.flush();
  }
  stop() { this.timers.forEach(clearTimeout); this.timers = []; }
  async close(): Promise<void> {
    const p = this.latest;
    if (p) await this.flush();
    /* another project may have been opened while this one was still saving */
    if (this.latest === p) this.latest = null;
  }

  /** Call after every change. The browser copy follows within a second, the folder shortly after. */
  change(p: Project): void {
    this.latest = p;
    this.stop();
    this.set({ state: 'saving' });
    this.timers.push(setTimeout(() => void this.chain(() => this.toBrowser()), 300));
    this.timers.push(setTimeout(() => void this.flush(), 1500));
  }

  /** Save now. `explicit` is the Save button: it always keeps a backup of what it replaces. */
  flush(explicit = false): Promise<void> {
    this.stop();
    return this.chain(async () => {
      await this.toBrowser();
      await this.toFolder(explicit);
    });
  }

  private async record(p: Project, text: string): Promise<Record_> {
    const old = await getRecord(p.id).catch(() => undefined);
    return { ...old, id: p.id, name: p.name, modified: p.modified, length: p.settings.length, width: p.settings.width, text, hidden: false };
  }

  private async toBrowser(): Promise<void> {
    const p = this.latest;
    if (!p) return;
    const text = writeProject(p);
    try {
      if (text !== this.browserText) { await putRecord(await this.record(p, text)); this.browserText = text; }
      if (this.latest === p) this.set({ state: this.folderText === text ? 'folder' : 'browser' });
    } catch (e) {
      this.browserText = '';
      this.set({ state: 'none', message: (e as DOMException).name === 'QuotaExceededError' ? 'The disk is full, so this browser cannot keep a copy. Download the project now.' : 'This browser cannot store the project. Download it to keep it.' });
    }
  }

  private async toFolder(explicit: boolean): Promise<void> {
    const p = this.latest, dir = this.connected;
    if (!p || !dir || this.status.conflict) return;
    const text = writeProject(p);
    try {
      const rec = await this.record(p, text);
      const base = safeName(p.name);
      const renamed = !!rec.fileName && rec.baseName !== base;
      /* a file that already holds exactly this project is ours: do not make a second one */
      const twin = !rec.fileName && (await readFile(dir, base + EXT)) === text ? base + EXT : null;
      const fileName = twin ?? (!rec.fileName || renamed ? await freeName(dir, p.name) : rec.fileName);
      const expected = fileName === rec.fileName ? rec.synced : undefined;
      const wantBackup = explicit || Date.now() - (this.backedUp.get(p.id) ?? 0) > BACKUP_EVERY;
      const result = await saveFile(dir, fileName, text, expected, wantBackup ? { id: p.id } : null);
      if (result === 'conflict') {
        this.set({ conflict: fileName, state: this.browserText === text ? 'browser' : 'none', message: `"${fileName}" was changed somewhere else since you opened it.` });
        return;
      }
      if (result === 'written' && wantBackup && expected !== undefined) this.backedUp.set(p.id, Date.now());
      /* after a rename, remove the old file only if nobody else has touched it */
      if (renamed && rec.fileName && rec.fileName !== fileName && (await readFile(dir, rec.fileName)) === rec.synced) await dir.removeEntry(rec.fileName);
      this.folderText = text;
      await putRecord({ ...rec, fileName, baseName: base, synced: text }).catch(() => {});
      if (this.latest === p) this.set({ state: 'folder', message: '' });
    } catch (e) {
      this.folderText = '';
      const denied = (e as DOMException).name === 'NotAllowedError';
      this.set({ state: this.browserText === text ? 'browser' : 'none', message: explain(e), needsReconnect: denied || this.status.needsReconnect });
    }
  }

  /** The file changed elsewhere: leave it alone and save this version beside it. */
  async keepBoth(): Promise<void> {
    const p = this.latest, dir = this.connected;
    if (!p || !dir) return;
    await this.chain(async () => {
      try {
        const rec = await this.record(p, writeProject(p));
        const fileName = await freeName(dir, p.name);
        await putRecord({ ...rec, fileName, baseName: safeName(p.name), synced: undefined });
        this.set({ conflict: null, message: '' });
        await this.toFolder(false);
        if (this.status.state === 'folder') this.set({ message: `Your version is saved as "${fileName}". The other file was not touched.` });
      } catch (e) {
        this.set({ message: explain(e) });
      }
    });
  }

  dismiss() { this.set({ message: '' }); }

  /** True if closing now would leave the newest change out of the connected folder (or lose it). */
  unsafeToClose(): boolean {
    if (!this.latest) return false;
    const text = writeProject(this.latest);
    return this.browserText !== text || (!!this.folder && this.folderText !== text);
  }
}
