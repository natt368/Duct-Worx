import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exampleShop } from '../../src/core/sample';
import { readProject, writeProject } from '../../src/core/schema';
import { getRecord } from '../../src/storage/db';
import { BACKUPS, backup, listBackups, readBackup, reconcile } from '../../src/storage/folder';
import { importText, openFromFolder, recent } from '../../src/storage/library';
import { Saver } from '../../src/storage/saver';
import { FakeFolder } from './fakeFolder';

let dir: FakeFolder, saver: Saver;
beforeEach(() => { dir = new FakeFolder(); saver = new Saver(); });
const rename = (p: ReturnType<typeof exampleShop>, name: string) => ({ ...p, name });

async function setup() {
  const p = exampleShop();
  await saver.open(p);
  await saver.connect(dir);
  return p;
}

describe('saving', () => {
  it('saves to the browser and the folder, and reopens identically', async () => {
    const p = await setup();
    expect(saver.status.state).toBe('folder');
    expect(readProject(dir.files.get('Example shop.ductworx')!)).toEqual(p);
    expect((await openFromFolder(dir, 'Example shop.ductworx')).project).toEqual(p);
    expect(readProject((await getRecord(p.id))!.text)).toEqual(p);
  });
  it('says browser only without a folder', async () => {
    await saver.open(exampleShop());
    expect(saver.status.state).toBe('browser');
  });
  it('never overwrites a file changed elsewhere, and can keep both', async () => {
    const p = await setup();
    const theirs = writeProject({ ...p, customer: 'Edited on the other computer' });
    dir.files.set('Example shop.ductworx', theirs);
    saver.change({ ...p, customer: 'Mine' });
    await saver.flush();
    expect(saver.status.conflict).toBe('Example shop.ductworx');
    expect(saver.status.state).toBe('browser');
    expect(saver.unsafeToClose()).toBe(true);
    expect(dir.files.get('Example shop.ductworx')).toBe(theirs);
    await saver.keepBoth();
    expect(dir.files.get('Example shop.ductworx')).toBe(theirs);
    expect(readProject(dir.files.get('Example shop (2).ductworx')!).customer).toBe('Mine');
    expect(saver.status.state).toBe('folder');
  });
  it('does not take over another project with the same name', async () => {
    await setup();
    const other = exampleShop();
    await saver.open(other);
    expect(dir.files.size).toBe(2);
    expect(readProject(dir.files.get('Example shop (2).ductworx')!).id).toBe(other.id);
  });
  it('renames the file with the project', async () => {
    const p = await setup();
    saver.change(rename(p, 'North bay'));
    await saver.flush();
    expect([...dir.files.keys()]).toEqual(['North bay.ductworx']);
  });
  it.each([
    ['QuotaExceededError', /disk is full/],
    ['NotAllowedError', /refused/],
  ])('on %s keeps the old file, keeps the browser copy and says so', async (fail, message) => {
    const p = await setup();
    const before = dir.files.get('Example shop.ductworx');
    dir.fail = fail;
    saver.change({ ...p, customer: 'new' });
    await saver.flush();
    expect(saver.status.state).toBe('browser');
    expect(saver.status.message).toMatch(message);
    expect(dir.files.get('Example shop.ductworx')).toBe(before);
    expect(readProject((await getRecord(p.id))!.text).customer).toBe('new');
  });
  it('keeps the last 10 backups', async () => {
    for (let i = 0; i < 14; i++) await backup(dir, 'abcdefgh-1', 'x.ductworx', 'v' + i, new Date(2026, 0, 1, 0, i));
    const files = [...dir.dirs.get(BACKUPS)!.files.values()];
    expect(files.length).toBe(10);
    expect(files).toContain('v13');
    expect(files).not.toContain('v3');
  });
  it('keeps a backup of what an explicit Save replaces', async () => {
    const p = await setup();
    const before = dir.files.get('Example shop.ductworx');
    saver.change({ ...p, customer: 'v2' });
    await saver.flush(true);
    expect([...dir.dirs.get(BACKUPS)!.files.values()]).toContain(before);
  });
});

describe('opening', () => {
  it('works out which copy is newer', () => {
    expect(reconcile(undefined, 'a')).toBe('file');
    expect(reconcile({ text: 'a' }, 'a')).toBe('same');
    expect(reconcile({ text: 'b', synced: 'a' }, 'a')).toBe('browser');
    expect(reconcile({ text: 'a', synced: 'a' }, 'b')).toBe('file');
    expect(reconcile({ text: 'b', synced: 'a' }, 'c')).toBe('both');
  });
  it('keeps both when the browser and the file both changed', async () => {
    const p = await setup();
    await saver.disconnect();
    saver.change({ ...p, customer: 'browser edit' });
    await saver.flush();
    dir.files.set('Example shop.ductworx', writeProject({ ...p, customer: 'folder edit' }));
    const o = await openFromFolder(dir, 'Example shop.ductworx');
    expect(o.project.customer).toBe('folder edit');
    expect((await recent()).some((r) => r.name === 'Example shop (browser copy)')).toBe(true);
  });
  it('uploading a different version makes a copy, and a damaged file changes nothing', async () => {
    const p = await setup();
    const o = await importText(writeProject({ ...p, customer: 'older' }), 'x.ductworx');
    expect(o.project.id).not.toBe(p.id);
    const count = (await recent()).length;
    await expect(importText('{"app":', 'bad.ductworx')).rejects.toThrow(/damaged/);
    expect((await recent()).length).toBe(count);
  });
});

describe('backups screen', () => {
  it('lists kept versions newest first and reads one back', async () => {
    const dir = new FakeFolder();
    expect((await listBackups(Object.assign(new FakeFolder(), { getDirectoryHandle: async () => { throw new DOMException('NotFoundError', 'NotFoundError'); } })))).toEqual([]);
    await backup(dir, 'abcdef123456', 'Bay 2.ductworx', 'one', new Date('2026-12-28T10:00:00Z'));
    await backup(dir, 'abcdef123456', 'Bay 2.ductworx', 'two', new Date('2026-12-29T10:00:00Z'));
    const list = await listBackups(dir);
    expect(list.map((b) => [b.id, b.project, b.when])).toEqual([['abcdef12', 'Bay 2', '2026-12-29T10:00:00.000Z'], ['abcdef12', 'Bay 2', '2026-12-28T10:00:00.000Z']]);
    expect(await readBackup(dir, list[1].file)).toBe('one');
  });
});
