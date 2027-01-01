/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  EMPTY,
  dataText,
  openKeptNotes,
  readLibrary,
  tableBlock,
  textBlock,
  type Library,
  type NotesRepository,
  type NotesStore,
} from '@kgx/desktop/data';
import {
  firstNotes,
  NotesSession,
  openNotes,
  textData,
  type NotesHost,
} from '@kgx/desktop/programs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fromDocument, openNotesData, toDocument } from '../src/index.js';
import { wordsOf } from '../src/sqlite/shared.js';

const NOW = Date.UTC(2026, 11, 24, 12);
const now = (): number => NOW;
const host: NotesHost = {
  open: async () => [],
  save: async () => undefined,
  copy: () => undefined,
  openLink: () => undefined,
};
let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-notes-'));
  file = join(folder, 'notes/notes.db');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const repository = (before?: string): NotesRepository => {
  const data = openNotesData({ file, ...(before === undefined ? {} : { before }) });
  return {
    ...(data.readOnly === undefined ? {} : { readOnly: data.readOnly }),
    load: async () => data.load(),
    save: async (change) => data.save(change),
    close: async () => data.close(),
  };
};
const sqlite = (): Promise<NotesStore> =>
  openKeptNotes(repository(), { first: () => firstNotes(NOW), now });
const page = async (): Promise<NotesStore> => {
  const path = join(folder, 'page.json');
  const port = {
    load: () => (existsSync(path) ? readFileSync(path, 'utf8') : null),
    save: (text: string) => writeFileSync(path, text),
  };
  return openNotes(port, () => firstNotes(NOW), now);
};

/** One rule for each place that keeps notes: what was there at the end is there at the start. */
describe.each([
  ['SQLite', sqlite],
  ['the page', page],
] as const)('notes in %s', (_name, open) => {
  const end = async (session: NotesSession): Promise<Library> => {
    await session.end();
    await session.store.close?.();
    return session.store.state();
  };
  const again = async (): Promise<Library> => {
    const store = await open();
    await store.close?.();
    return store.state();
  };

  it('keeps the first notes', async () => {
    const session = new NotesSession(await open(), host, now);
    session.prefer({ size: 15 });
    const left = await end(session);
    expect(left.notes.length).toBeGreaterThan(3);
    const kept = await again();
    expect({ ...kept, files: null }).toEqual({ ...left, files: null });
    const [file] = Object.values(left.files);
    const same = kept.files[file?.id ?? ''];
    expect(dataText(same?.data ?? '')).toBe(dataText(file?.data ?? '-'));
  });

  it('keeps every change, over several sessions', async () => {
    const one = new NotesSession(await open(), host, now);
    one.addFolder('Tea');
    one.create([
      textBlock('title', 'Sencha'),
      tableBlock([
        ['a', ''],
        ['|', 'c\nd'],
      ]),
    ]);
    one.attach([
      { name: 'a.txt', mime: 'text/plain', size: 2, data: textData('text/plain', 'hi') },
    ]);
    one.pin(one.note()?.id ?? '');
    const first = await end(one);
    const kept = await again();
    expect(kept.notes).toEqual(first.notes);
    expect(Object.keys(kept.files)).toEqual(Object.keys(first.files));
    const two = new NotesSession(await open(), host, now);
    const [gone, thrown] = two.listed();
    two.remove(gone?.id ?? '');
    two.remove(gone?.id ?? '', true);
    two.remove(thrown?.id ?? '');
    two.prefer({ size: 20, gallery: true });
    const second = await end(two);
    expect(second.notes).toHaveLength(first.notes.length - 1);
    expect((await again()).notes).toEqual(second.notes);
    expect((await again()).preferences).toEqual(second.preferences);
  });

  it('keeps a locked note locked', async () => {
    const session = new NotesSession(await open(), host, now);
    session.create([textBlock('title', 'Plan'), textBlock('body', 'marzipan')]);
    const id = session.note()?.id ?? '';
    await session.lock(id, 'yuzu');
    await end(session);
    const next = new NotesSession(await open(), host, now);
    expect(await next.unlock(id, 'other')).toBe(false);
    expect(await next.unlock(id, 'yuzu')).toBe(true);
    const note = next.note(id);
    expect(note && next.blocksOf(note)?.at(1)).toMatchObject({ runs: [{ text: 'marzipan' }] });
    await end(next);
  });
});

describe('notes in SQLite', () => {
  it('loads attachment metadata without serializing a copy of its bytes', () => {
    const db = openNotesData({ file });
    try {
      const data = 'data:text/plain;base64,' + Buffer.alloc(262144, 65).toString('base64');
      db.save({
        folders: EMPTY.folders,
        files: [{ id: 'a', name: 'a.txt', mime: 'text/plain', size: 262144, data }],
      });
      const index = db.index();
      expect(index?.files[0]?.size).toBe(262144);
      expect(JSON.stringify(index).length).toBeLessThan(4096);
      expect(db.load()?.files['a']?.data).toBe(data);
    } finally {
      db.close();
    }
  });

  it('writes a document that other editors read, and takes it back the same', () => {
    const { notes } = firstNotes(NOW);
    for (const { blocks } of notes) expect(fromDocument(toDocument(blocks))).toEqual(blocks);
    const marks = { bold: true, link: 'https://example.org', highlight: 'mint' } as const;
    const blocks = [textBlock('check', [{ text: 'x', marks }], { checked: true, indent: 2 })];
    expect(fromDocument(JSON.parse(JSON.stringify(toDocument(blocks))))).toEqual(blocks);
    expect(toDocument(blocks).content?.[0]).toMatchObject({
      type: 'list_item',
      content: [{ marks: [{ type: 'strong' }, { type: 'highlight' }, { type: 'link' }] }],
    });
  });

  it('finds words by their beginning, never what is locked or deleted', async () => {
    const session = new NotesSession(await sqlite(), host, now);
    session.create([textBlock('title', 'Crème brûlée'), textBlock('body', 'Vanilla and sugar')]);
    session.create([textBlock('title', 'Secret'), textBlock('body', 'marzipan')]);
    const secret = session.note()?.id ?? '';
    await session.store.flush();
    const data = openNotesData({ file, readOnly: true });
    expect(data.search('marzipan')).toHaveLength(1);
    await session.lock(secret, 'yuzu');
    await session.store.flush();
    expect(data.search('marzipan')).toEqual([]);
    expect(data.search('secret')).toMatchObject([{ locked: true, excerpt: '' }]);
    expect(data.search('creme bru')).toMatchObject([{ title: 'Crème brûlée', locked: false }]);
    expect(data.search('sug')[0]?.excerpt).toContain('sugar');
    expect(data.search('" OR * NEAR(')).toEqual([]);
    session.remove(secret);
    await session.store.flush();
    expect(data.search('secret')).toEqual([]);
    data.close();
    await session.store.close?.();
    // The words of a note are nowhere in the files once it is locked, not in its old pages either.
    expect(readFileSync(file).includes('marzipan')).toBe(false);
    expect(wordsOf('Milch & Honig')).toBe('"Milch"* "Honig"*');
  });

  it('takes the notes of the file before once, and leaves the file', async () => {
    const before = join(folder, 'notes.json');
    const old = firstNotes(NOW);
    writeFileSync(before, JSON.stringify(old));
    const store = await openKeptNotes(repository(before), { now });
    expect(store.state().notes).toEqual(readLibrary(JSON.stringify(old))?.notes);
    store.set((library) => ({ ...library, notes: library.notes.slice(1) }));
    await store.close?.();
    expect(JSON.parse(readFileSync(before, 'utf8'))).toEqual(JSON.parse(JSON.stringify(old)));
    const again = await openKeptNotes(repository(before), { now });
    expect(again.state().notes).toHaveLength(old.notes.length - 1);
    await again.close?.();
  });

  it('does not begin anew over notes that it cannot read', () => {
    const before = join(folder, 'notes.json');
    writeFileSync(before, '{ half');
    expect(() => openNotesData({ file, before })).toThrow(/left alone/);
    expect(() => openNotesData({ file, before })).toThrow(/left alone/);
  });

  it('says that a change is not saved, and saves it with the next one', async () => {
    const real = repository();
    let full = true;
    const store = await openKeptNotes(
      {
        ...real,
        save: (change) => (full ? Promise.reject(new Error('disk full')) : real.save(change)),
      },
      { first: () => firstNotes(NOW), now },
    );
    expect(store.problem.state()).toEqual({
      text: 'The last changes are not saved: {reason}',
      values: { reason: 'disk full' },
    });
    full = false;
    await store.flush();
    expect(store.problem.state()).toBeNull();
    expect((await real.load())?.notes).toHaveLength(store.state().notes.length);
    await real.close();
  });

  it('shows notes of a newer version and changes nothing in them', async () => {
    await (await sqlite()).close?.();
    const raw = new DatabaseSync(file);
    raw.exec('PRAGMA user_version = 99');
    raw.close();
    const store = await sqlite();
    expect(store.problem.state()).toContain('newer');
    expect(store.state().notes.length).toBeGreaterThan(3);
    store.set((library) => ({ ...library, notes: [] }));
    await store.close?.();
    expect((await sqlite()).state().notes.length).toBeGreaterThan(3);
  });
});
