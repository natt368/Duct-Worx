import type { Folder } from '../../src/storage/folder';

/** An in-memory folder that can fail the way real ones do. */
export class FakeFolder implements Folder {
  files = new Map<string, string>();
  dirs = new Map<string, FakeFolder>();
  fail: string | null = null;
  constructor(public name = 'Jobs') {}
  private err(name: string) { return new DOMException(name, name); }
  async getFileHandle(n: string, o?: { create?: boolean }) {
    if (this.fail === 'NotAllowedError') throw this.err('NotAllowedError');
    if (!this.files.has(n) && !o?.create) throw this.err('NotFoundError');
    return {
      getFile: async () => ({ text: async () => this.files.get(n)!, lastModified: 0 }),
      createWritable: async () => {
        let buf = '';
        if (!this.files.has(n)) this.files.set(n, '');
        return {
          write: async (d: string) => { if (this.fail === 'QuotaExceededError') throw this.err('QuotaExceededError'); buf += d; },
          close: async () => { this.files.set(n, buf); },
          abort: async () => {},
        };
      },
    };
  }
  async getDirectoryHandle(n: string) { if (!this.dirs.has(n)) this.dirs.set(n, new FakeFolder(n)); return this.dirs.get(n)!; }
  async removeEntry(n: string) { this.files.delete(n); }
  async *keys() { yield* [...this.files.keys()]; }
}
