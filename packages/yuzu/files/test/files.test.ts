/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { createMemoryFileSystem, type FileOperation, type FileSystemAdapter } from '@kgx/ui';
import { createMemorySystem } from '@kgx/yuzu-host/memory';
import { createValue } from '@kgx/desktop';
import {
  APPLICATIONS,
  createFakeRecents,
  createFakeVolumes,
  openFiles,
  placesOf,
  remembered,
  type Programs,
} from '../src/index.js';
import { APPS, IMAGE } from './image.js';

const HOME = '/home/yuzu';
const { signal } = new AbortController();

function open(installer?: Programs) {
  const launched: (readonly [string, readonly string[]])[] = [];
  const wishes = createValue({ hidden: false });
  const system = createMemorySystem({
    image: IMAGE,
    home: HOME,
    platform: { os: 'web', engine: 'web' },
    apps: APPS,
    launch: (app, files) => void launched.push([app, files]),
  });
  const { fs, associations, registry } = system.host('files');
  const volumes = createFakeVolumes(fs, [
    { id: 'stick', name: 'Stick', kind: 'removable', ejectable: true, folder: '/media/stick' },
  ]);
  let time = 0;
  const recents = createFakeRecents(() => (time += 1));
  const report = (message: string): never => {
    throw new Error(message);
  };
  const direct = {
    ...associations,
    list: () => registry.list(),
    open: (id: string, files?: readonly string[]) => registry.open(id, files),
  };
  const opening = remembered(direct, recents, report);
  const programs = createMemoryFileSystem({
    id: 'volume',
    name: 'volume',
    children: [{ id: APPLICATIONS, name: APPLICATIONS, children: [{ id: 'app', name: 'Notes' }] }],
  });
  const places = placesOf(fs.places).flatMap(({ items }) => items.map(({ id }) => id));
  const files = openFiles({
    fs,
    programs,
    ...(installer ? { installer } : {}),
    opening,
    recents,
    volumes,
    wishes,
  });
  return { files, places, launched, wishes, volumes, fs };
}
const names = async (files: FileSystemAdapter, folder: string, query?: string) =>
  (await files.list(folder, { signal, query })).entries.map(({ name }) => name);
const run = async (files: FileSystemAdapter, operation: FileOperation) =>
  files.execute?.(operation, signal);

describe('the files of the page', () => {
  it('opens every place at the side', async () => {
    const { files, places } = open();
    for (const place of places) await files.list(place, { signal });
    expect(await names(files, APPLICATIONS)).toEqual(['Notes']);
    const { path } = await files.list(`${HOME}/Documents`, { signal });
    expect(path.map(({ name }) => name)).toEqual(['YuzuOS', 'home', 'yuzu', 'Documents']);
  });

  it('finds what is deep in a folder', async () => {
    expect(await names(open().files, `${HOME}/Documents`, 'yuzu')).toEqual(['Yuzu Tea.txt']);
  });

  it('throws a file away and brings it back, and says when a name is taken', async () => {
    const { files } = open();
    const id = `${HOME}/Documents/Letter.txt`;
    let told = 0;
    files.subscribe?.(() => (told += 1));
    await run(files, { type: 'trash', id });
    const [thrown] = (await files.list('Trash', { signal })).entries;
    expect(thrown).toMatchObject({ name: 'Letter.txt', inTrash: true });
    expect(told).toBe(1);
    await run(files, { type: 'restore', id: thrown?.id ?? '' });
    await expect(run(files, { type: 'rename', id, name: 'Budget 2026.txt' })).rejects.toMatchObject(
      { code: 'conflict' },
    );
    await expect(run(files, { type: 'trash', id: `${HOME}/Music` })).rejects.toMatchObject({
      code: 'readOnly',
    });
    const copy = await run(files, { type: 'duplicate', id });
    expect(copy?.name).toBe('Letter 2.txt');
  });

  it('installs a program that is dropped on the others, runs one where it lies, removes one', async () => {
    const taken = new Set<string>();
    const installer: Programs = {
      look: async (path) => (path.endsWith('Tea.app') ? { name: 'Tea' } : null),
      run: vi.fn(async () => undefined),
      install: async (path, replace) => {
        if (taken.has(path) && !replace) return false;
        taken.add(path);
        return true;
      },
      remove: vi.fn(async () => undefined),
    };
    const { files, fs } = open(installer);
    const folder = `${HOME}/Downloads`;
    const id = `${folder}/Tea.app`;
    for (const name of ['Tea.app', 'Other.app']) await fs.makeFolder(`${folder}/${name}`);
    const { entries } = await files.list(folder, { signal });
    const [tea, other] = ['Tea', 'Other.app'].map((name) => entries.find((e) => e.name === name));
    expect(tea).toMatchObject({ type: 'file', kind: 'Application' });
    expect(tea?.can).not.toContain('rename');
    expect(other?.type).toBe('directory');
    if (tea) await files.open?.(tea, signal);
    expect(installer.run).toHaveBeenCalledWith(id);
    const drop = { type: 'copy', id, parentId: APPLICATIONS } as const;
    await run(files, drop);
    await expect(run(files, drop)).rejects.toMatchObject({ code: 'conflict' });
    await run(files, { ...drop, type: 'move', conflict: 'replace' });
    expect(await fs.stat(id)).toBeNull();
    await run(files, { type: 'trash', id: 'app/org.example.tea' });
    expect(installer.remove).toHaveBeenCalledWith('org.example.tea');
    await expect(run(open().files, drop)).rejects.toMatchObject({ code: 'readOnly' });
  });

  it('looks into a program, and says how much space is left', async () => {
    const { files, fs } = open({
      look: async (path) => (path.endsWith('Tea.app') ? { name: 'Tea', elsewhere: true } : null),
      run: vi.fn(),
      install: vi.fn(),
      remove: vi.fn(),
      folderOf: (id) => (id === 'org.example.tea' ? '/usr/Tea.app' : undefined),
    });
    const id = `${HOME}/Downloads/Tea.app`;
    await fs.makeFolder(`${id}/Contents`);
    const { entries } = await files.list(`${HOME}/Downloads`, { signal });
    const tea = entries.find((one) => one.id === id);
    expect(tea).toMatchObject({ type: 'file', info: { System: 'Made for another system' } });
    expect(tea && files.contentsOf?.(tea)).toBe(id);
    expect(await names(files, id)).toEqual(['Contents']);
    const kind = 'Application';
    expect(files.contentsOf?.({ id: 'app/org.example.tea', kind })).toBe('/usr/Tea.app');
    expect(files.contentsOf?.({ id: '/x/Tea.AppImage', kind })).toBeUndefined();
    expect(files.contentsOf?.({ id })).toBeUndefined();
    // A page does not always know.
    expect(await files.space?.('Trash')).toBeNull();
  });

  it('adds up what is in a folder', async () => {
    const { files, fs } = open();
    await fs.makeFolder(`${HOME}/Sum/deep`);
    await fs.write(`${HOME}/Sum/a.txt`, '12345');
    await fs.write(`${HOME}/Sum/deep/b.txt`, '123');
    const folder = { type: 'directory', id: `${HOME}/Sum`, name: 'Sum', parentId: HOME } as const;
    const tell = vi.fn();
    await files.measure?.(folder, signal, tell);
    expect(tell).toHaveBeenLastCalledWith(8, 3);
    const away = vi.fn();
    await files.measure?.({ ...folder, id: '/' }, signal, away);
    expect(away).not.toHaveBeenCalled();
  });

  it('packs files, takes archives apart, and opens one by doing so', async () => {
    const { files } = open();
    const folder = `${HOME}/Documents`;
    const { entries } = await files.list(folder, { signal });
    const ids = entries.filter(({ type }) => type === 'file').map(({ id }) => id);
    const archive = await run(files, { type: 'compress', ids, parentId: folder });
    if (!archive) throw new Error('No archive.');
    expect(archive.name).toBe('Archive.zip');
    expect(files.isArchive?.(archive)).toBe(true);
    const out = await run(files, { type: 'extract', id: archive.id, parentId: folder });
    expect(out).toMatchObject({ name: 'Archive', type: 'directory' });
    await files.open?.(archive, signal);
    expect(await names(files, `${folder}/Archive 2`)).toHaveLength(ids.length);
  });

  it('has a place for each tag, and one for the disks of a network', async () => {
    const { files, volumes } = open();
    const id = `${HOME}/Documents/Letter.txt`;
    await run(files, { type: 'setTags', id, tags: ['Red'] });
    const { entries, path } = await files.list('tag:Red', { signal });
    expect(entries.map(({ name }) => name)).toEqual(['Letter.txt']);
    expect(entries[0]?.ancestors?.at(-1)?.name).toBe('Documents');
    expect(path[0]).toMatchObject({ name: 'Red', virtual: true });
    expect(files.tagOf?.('tag:Red')).toBe('Red');
    const server = await volumes.connect('smb://studio/Shared%20Work');
    await run(files, { type: 'createFile', parentId: server, name: 'plan.txt' });
    expect(await names(files, 'Network')).toEqual(['Shared Work']);
    await expect(volumes.connect('no address')).rejects.toThrow('smb://');
    await volumes.eject('smb://studio/Shared%20Work');
    expect(await names(files, 'Network')).toEqual([]);
  });

  it('begins the way on a disk with the disk', async () => {
    const { path } = await open().files.list('/media/stick', { signal });
    expect(path.map(({ name }) => name)).toEqual(['Stick']);
  });

  it('opens a file with the program for it, with another, and always with that', async () => {
    const { files, launched } = open();
    const { entries } = await files.list(`${HOME}/Documents`, { signal });
    const letter = entries.find(({ name }) => name === 'Letter.txt');
    if (!letter) throw new Error('The letter is missing.');
    expect(letter.kind).toBe('Plain text document');
    expect(await files.openers?.(letter)).toEqual([
      { id: 'notes', name: 'Notes' },
      { id: 'edit', name: 'Edit' },
      { id: 'photos', name: 'Photos', other: true },
    ]);
    await files.open?.(letter, signal);
    await files.open?.(letter, signal, 'edit');
    await files.setOpener?.(letter, 'photos');
    await files.open?.(letter, signal);
    expect(launched).toEqual([
      ['notes', [letter.id]],
      ['edit', [letter.id]],
      ['photos', [letter.id]],
    ]);
    const thing = { ...letter, id: `${HOME}/thing.xyz`, name: 'thing.xyz' };
    await expect(files.open?.(thing, signal)).rejects.toThrow('No program opens “thing.xyz”.');
  });

  it('has a place for the files that were opened lately', async () => {
    const { files, fs } = open();
    const { entries } = await files.list(`${HOME}/Documents`, { signal });
    const [first, second] = entries.filter(({ type }) => type === 'file');
    if (!first || !second) throw new Error('Two files are missing.');
    const told = vi.fn();
    files.subscribe?.(told);
    await files.open?.(first, signal);
    await files.open?.(second, signal);
    await vi.waitFor(async () =>
      expect(await names(files, 'Recents')).toEqual([second.name, first.name]),
    );
    expect(told).toHaveBeenCalled();
    const found = await files.list('Recents', { signal });
    expect(found.path[0]?.virtual).toBe(true);
    expect(found.entries[0]).toMatchObject({ opened: 2, parentId: `${HOME}/Documents` });
    await fs.trash(second.id);
    expect(await names(files, 'Recents')).toEqual([first.name]);
  });

  it('shows names with a dot only to who wants them', async () => {
    const { files, wishes, fs } = open();
    await fs.write(`${HOME}/.profile`, '');
    expect(await names(files, HOME)).not.toContain('.profile');
    let told = 0;
    files.subscribe?.(() => (told += 1));
    wishes.set(() => ({ hidden: true }));
    expect(told).toBe(1);
    expect(await names(files, HOME)).toContain('.profile');
  });

  it('replaces, keeps both, deletes one thing of the trash and takes changes back', async () => {
    const { files, fs } = open();
    const [from, to] = [`${HOME}/Documents/Letter.txt`, `${HOME}/Desktop`];
    await fs.write(`${to}/Letter.txt`, 'other');
    const copy = { type: 'copy', id: from, parentId: to } as const;
    await expect(run(files, copy)).rejects.toMatchObject({ code: 'conflict' });
    await run(files, { ...copy, conflict: 'keepBoth' });
    expect(await names(files, to)).toContain('Letter 2.txt');
    await run(files, { ...copy, conflict: 'replace' });
    expect(await fs.readText(`${to}/Letter.txt`)).toContain('Dear');
    await run(files, { type: 'undo' });
    expect(await fs.readText(`${to}/Letter.txt`)).toBe('other');
    await run(files, { type: 'trash', id: from });
    await run(files, { type: 'trash', id: `${to}/Letter.txt` });
    const [first] = (await files.list('Trash', { signal })).entries;
    await run(files, { type: 'delete', id: first?.id ?? '' });
    expect(await names(files, 'Trash')).toHaveLength(1);
  });
});
