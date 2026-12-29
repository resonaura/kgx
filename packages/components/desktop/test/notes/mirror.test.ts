/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { createMemoryStore } from '../../src/mocks/system.js';
import type { EditorDisk } from '../../src/programs/editor/host.js';
import { NotesFolderSync, openNotes } from '../../src/programs/notes/index.js';
import * as change from '../../src/programs/notes/library/change.js';
import { firstNotes } from '../../src/programs/notes/samples.js';
import { textBlock } from '../../src/programs/notes/text/types.js';

const ROOT = '/home/yuzu/Notes';
const NOW = 1_700_000_000_000;

/** A folder of files, as far as the notes need one. */
function folder() {
  const files = new Map<string, Uint8Array>();
  const disk: EditorDisk = {
    places: [{ id: 'notes', label: 'Notes', path: ROOT, icon: 'file' }],
    list: async () =>
      [...files].map(([path, { length }]) => ({
        path,
        name: path.slice(ROOT.length + 1),
        kind: 'file' as const,
        size: length,
        modified: NOW,
      })),
    read: async (path) => files.get(path) ?? Promise.reject(new Error(path)),
    exists: async (path) => files.has(path),
    write: async (path, data) => void files.set(path, new Uint8Array(data)),
    move: async (from, to) => {
      const data = files.get(from);
      files.delete(from);
      if (data) files.set(to, data);
    },
  };
  return { disk, files };
}
const open = (keep = createMemoryStore()) => ({
  keep,
  store: openNotes(keep, () => firstNotes(NOW)),
});
type Store = ReturnType<typeof open>['store'];
const walkOf = (store: Store) => {
  const note = store
    .state()
    .notes.find(({ blocks }) => blocks.some((block) => block.type === 'file'));
  if (!note) throw new Error('No note has a picture.');
  return note;
};
const begin = async (store: Store, disk: EditorDisk) => {
  const sync = new NotesFolderSync({ store, disk, root: ROOT, now: () => NOW + 1000 });
  await sync.start();
  return sync;
};

it('leaves notes as they are when their files say the same', async () => {
  const { disk } = folder();
  const { store } = open();
  (await begin(store, disk)).dispose();
  const before = store.state();

  (await begin(store, disk)).dispose();

  expect(store.state()).toBe(before);
});

it('keeps the pictures of a note whose text was changed in another program', async () => {
  const { disk, files } = folder();
  const { store } = open();
  const picture = walkOf(store).blocks.find((block) => block.type === 'file');
  const sync = await begin(store, disk);
  const path = await sync.pathForNote(walkOf(store).id);
  const text = new TextDecoder().decode(files.get(path ?? ''));
  files.set(path ?? '', new TextEncoder().encode(text.replace('an hour', 'two hours')));

  await sync.syncFromDisk();
  sync.dispose();

  const { blocks } = walkOf(store);
  expect(JSON.stringify(blocks)).toContain('two hours');
  expect(blocks).toContainEqual(picture);
});

it('brings back a picture of which only the name was left', async () => {
  const { disk } = folder();
  const { store } = open();
  const walk = walkOf(store);
  const lost = walk.blocks.map((block) =>
    block.type === 'file'
      ? textBlock('body', '![Ridge at Dusk.svg](Ridge%20at%20Dusk.svg)')
      : block,
  );
  store.set((library) => ({ ...change.write(library, walk.id, lost, NOW), files: library.files }));
  (await begin(store, disk)).dispose();

  (await begin(store, disk)).dispose();

  expect(walkOf(store).id).toBe(walk.id);
  expect(walkOf(store).edited).toBe(NOW);
});
