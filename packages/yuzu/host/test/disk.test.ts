/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { MemoryDiskStorage, type DiskCommit, type DiskImage } from '../src/memory.js';
import { HOME, IMAGE, system } from './system.js';

const LETTER = `${HOME}/Documents/Letter.txt`;
const later = (text: string, more: DiskImage['entries'] = []): DiskImage => ({
  time: IMAGE.time + 1,
  entries: [
    ...IMAGE.entries.map((entry) => (entry.path === LETTER ? { ...entry, data: text } : entry)),
    ...more,
  ],
});
const disk = (...from: Parameters<typeof system>) => system(...from).host('files').fs;

class Failing extends MemoryDiskStorage {
  broken = false;

  override commit(change: DiskCommit): Promise<void> {
    if (!this.broken) return super.commit(change);
    return Promise.reject(new DOMException('no room', 'QuotaExceededError'));
  }
}

describe('a virtual disk', () => {
  it('is there after a restart', async () => {
    const storage = new MemoryDiskStorage();
    const first = disk(storage);
    await first.write(`${HOME}/Desktop/a.txt`, 'kept');
    const { id } = await first.trash(LETTER);
    const second = disk(storage);
    expect(await second.readText(`${HOME}/Desktop/a.txt`)).toBe('kept');
    expect(await second.stat(LETTER)).toBeNull();
    expect((await second.restore(id)).path).toBe(LETTER);
    expect(await second.readText(LETTER)).toBe('Dear yuzu,');
  });

  it('changes nothing when a change cannot be kept', async () => {
    const storage = new Failing();
    const fs = disk(storage);
    await fs.makeFolder(`${HOME}/Documents/a`);
    await fs.write(`${HOME}/Documents/a/one`, '1');
    storage.broken = true;
    await expect(fs.copy(`${HOME}/Documents/a`, `${HOME}/Desktop/a`)).rejects.toMatchObject({
      code: 'full',
    });
    await expect(fs.write(`${HOME}/Documents/a/one`, '2')).rejects.toMatchObject({ code: 'full' });
    storage.broken = false;
    expect(await fs.list(`${HOME}/Desktop`)).toEqual([]);
    expect(await fs.readText(`${HOME}/Documents/a/one`)).toBe('1');
    expect(await fs.undo()).toBe('write one');
  });

  it('gets what a new image has, and keeps what the person did', async () => {
    const storage = new MemoryDiskStorage();
    const old = disk(storage);
    await old.copy(LETTER, `${HOME}/Desktop/Mine.txt`);
    await old.write(`${HOME}/Pictures/new`, 'of the person');
    const image = later('Dear new yuzu,', [
      { path: `${HOME}/Documents/Second.txt`, data: '2' },
      { path: `${HOME}/Pictures/new`, protected: true },
    ]);
    const fs = disk(storage, image);
    expect(await fs.readText(LETTER)).toBe('Dear new yuzu,');
    expect(await fs.readText(`${HOME}/Documents/Second.txt`)).toBe('2');
    expect(await fs.readText(`${HOME}/Desktop/Mine.txt`)).toBe('Dear yuzu,');
    expect(await fs.readText(`${HOME}/Pictures/new 2`)).toBe('of the person');
    await fs.write(LETTER, 'my own');
    await fs.remove(`${HOME}/Documents/Second.txt`);
    const third = disk(storage, later('Dear third yuzu,', image.entries.slice(-2)));
    expect(await third.readText(LETTER)).toBe('my own');
    expect(await third.stat(`${HOME}/Documents/Second.txt`)).toBeNull();
  });

  it('does not touch a disk of a later version or one that is damaged', async () => {
    for (const saved of [
      '{"version":99,"nodes":[],"gone":[]}',
      '{"version":1,"nodes":[{}]}',
      '[',
    ]) {
      const storage = new MemoryDiskStorage(saved);
      await expect(disk(storage).write(`${HOME}/a`, 'x')).rejects.toThrow();
      expect(await storage.load()).toBe(saved);
    }
  });

  it('drops the bytes that nothing needs any more', async () => {
    const storage = new MemoryDiskStorage();
    const fs = disk(storage);
    await fs.write(`${HOME}/a`, 'x');
    await fs.copy(`${HOME}/a`, `${HOME}/b`);
    expect(storage.size).toBe(1);
    await fs.trash(`${HOME}/a`);
    await fs.trash(`${HOME}/b`);
    expect(storage.size).toBe(1);
    await fs.emptyTrash();
    expect(storage.size).toBe(0);
    expect(await fs.undo()).toBeNull();
  });

  it('protects the system and what holds it, but takes its tags', async () => {
    const fs = disk();
    for (const change of [
      () => fs.write('/system/version', '2'),
      () => fs.move(`${HOME}/Documents`, `${HOME}/Desktop/Documents`),
      () => fs.trash('/home'),
    ])
      await expect(change()).rejects.toMatchObject({ code: 'protected' });
    expect((await fs.setTags(`${HOME}/Documents`, ['Red'])).tags).toEqual(['Red']);
  });

  it('does what is asked in the order of asking', async () => {
    const fs = disk();
    const path = `${HOME}/Desktop/a`;
    const asked = [fs.write(path, '1'), fs.move(path, `${path}b`), fs.write(path, '2')];
    expect(await fs.readText(`${path}b`)).toBe('1');
    await Promise.all(asked);
    expect(await fs.readText(path)).toBe('2');
  });
});

describe('the programs of a system', () => {
  it('show their menus and badges to the shell alone', async () => {
    const all = system();
    const notes = all.host('notes');
    let shown = 0;
    all.onLook(() => (shown += 1));
    const chosen: string[] = [];
    notes.applicationMenu.onSelect((id) => chosen.push(id));
    await notes.applicationMenu.set([{ type: 'submenu', label: 'File', items: [] }]);
    await notes.dock.setBadge('2');
    expect(all.look('notes')).toMatchObject({ badge: '2', menus: [{ label: 'File' }] });
    expect(all.look('files').badge).toBeNull();
    all.select('notes', 'new');
    expect(chosen).toEqual(['new']);
    all.closed('notes');
    all.select('notes', 'new');
    expect([chosen.length, shown, all.look('notes').badge]).toEqual([1, 3, null]);
  });

  it('have settings of their own and start each other', async () => {
    const started: unknown[] = [];
    const all = system(undefined, IMAGE, (app, files) => started.push([app, files]));
    const [files, notes] = [all.host('files'), all.host('notes')];
    await files.settings.set('view', 'list');
    expect(await notes.settings.get('view')).toBeUndefined();
    await files.registry.open('notes', [LETTER]);
    expect(started).toEqual([['notes', [LETTER]]]);
    expect((await files.associations.appsFor('text/plain')).map(({ id }) => id)).toEqual([
      'notes',
      'textedit',
    ]);
  });
});
