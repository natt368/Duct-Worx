/* The recovery copy in the browser (IndexedDB). */
export interface Record_ {
  id: string;
  name: string;
  modified: string;
  length: number;
  width: number;
  /** the project as it is in this browser */
  text: string;
  /** file in the connected folder, and exactly what it held when last read or written */
  fileName?: string;
  baseName?: string;
  synced?: string;
  /** removed from the recent list (the folder file is left alone) */
  hidden?: boolean;
}

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise((ok, fail) => {
    const r = indexedDB.open('duct-worx', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('projects', { keyPath: 'id' });
      r.result.createObjectStore('kv');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { opening = null; fail(r.error); };
  }));
}

/** Resolves only once the change is really committed. */
async function run<T>(store: 'projects' | 'kv', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise((ok, fail) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => ok(req.result as T);
    t.onerror = () => fail(t.error ?? req.error);
    t.onabort = () => fail(t.error ?? new DOMException('Save was stopped', 'AbortError'));
  });
}

export const getRecord = (id: string) => run<Record_ | undefined>('projects', 'readonly', (s) => s.get(id));
export const allRecords = () => run<Record_[]>('projects', 'readonly', (s) => s.getAll());
export const putRecord = (r: Record_) => run<void>('projects', 'readwrite', (s) => s.put(r));
export const getValue = <T>(k: string) => run<T | undefined>('kv', 'readonly', (s) => s.get(k));
export const setValue = (k: string, v: unknown) => run<void>('kv', 'readwrite', (s) => s.put(v, k));
export const deleteValue = (k: string) => run<void>('kv', 'readwrite', (s) => s.delete(k));
