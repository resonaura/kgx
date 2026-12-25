/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { createMemoryFileSystem, type FileOperation, type FileSystemAdapter } from '@kgx/ui';
import { createMemorySystem } from '@kgx/yuzu-host/memory';
import { APPLICATIONS, openFiles, placesOf } from '../src/files.js';
import { IMAGE } from '../src/system.js';

const HOME = '/home/yuzu';
const { signal } = new AbortController();

function open(): { files: FileSystemAdapter; places: readonly string[] } {
  const system = createMemorySystem({
    image: IMAGE,
    home: HOME,
    platform: { os: 'web', engine: 'web' },
  });
  const { fs } = system.host('files');
  const programs = createMemoryFileSystem({
    id: 'volume',
    name: 'volume',
    children: [{ id: APPLICATIONS, name: APPLICATIONS, children: [{ id: 'app', name: 'Notes' }] }],
  });
  const places = placesOf(fs).flatMap(({ items }) => items.map(({ id }) => id));
  return { files: openFiles(fs, programs), places };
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
});
