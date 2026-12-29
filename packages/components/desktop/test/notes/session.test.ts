/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StorePort } from '../../src/core/ports.js';
import {
  firstNotes,
  NotesSession,
  openNotes,
  textData,
  type NotesHost,
} from '../../src/programs/notes/index.js';
import { KEPT } from '../../src/programs/notes/library/change.js';
import { readLibrary } from '../../src/programs/notes/library/read.js';
import { ALL, FIRST_FOLDER, TRASH } from '../../src/programs/notes/library/types.js';
import { titleOf } from '../../src/programs/notes/library/view.js';

const NOW = Date.UTC(2026, 11, 24, 12);
const DAY = 86_400_000;

function memory(text: string | null = null): StorePort & { text: () => string | null } {
  let kept = text;
  return { load: () => kept, save: (next) => void (kept = next), text: () => kept };
}

const hostOf = (more: Partial<NotesHost> = {}): NotesHost => ({
  open: async () => [],
  save: vi.fn(async () => undefined),
  copy: vi.fn(),
  openLink: vi.fn(),
  ...more,
});

const start = (store = memory(), host = hostOf()): NotesSession =>
  new NotesSession(
    openNotes(
      store,
      () => firstNotes(NOW),
      () => NOW,
    ),
    host,
    () => NOW,
  );
const titles = (session: NotesSession): readonly string[] => session.listed().map(titleOf);
const type = (session: NotesSession, text: string): void => {
  for (const letter of text) session.writer()?.type(0, letter);
};

beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => void vi.useRealTimers());

describe('the library of notes', () => {
  it('is there again after the program ended', async () => {
    const store = memory();
    const session = start(store);
    session.create();
    type(session, 'Tickets');
    await session.end();
    const again = start(store);
    expect(titles(again)).toContain('Tickets');
    expect(again.store.state()).toEqual(session.store.state());
  });

  it('is saved a moment after each change, without the end of the program', () => {
    const store = memory();
    const session = start(store);
    session.create();
    type(session, 'Tickets');
    expect(store.text()).toBeNull();
    vi.advanceTimersByTime(500);
    expect(store.text()).toContain('Tickets');
  });

  it('is never written over when it cannot be read', () => {
    for (const broken of ['{', '[]', '{"version":99}', '"text"']) {
      const store = memory(broken);
      const session = start(store);
      expect(session.store.problem.state()).toContain('cannot be read');
      session.create();
      type(session, 'new');
      session.store.flush();
      expect(store.text()).toBe(broken);
    }
  });

  it('says so while it cannot be saved, and stops saying it after', () => {
    const save = vi.fn((): void => {
      throw new Error('The disk is full');
    });
    const session = start({ ...memory(), save });
    session.pin(session.listed()[0]?.id ?? '');
    session.store.flush();
    expect(session.store.problem.state()).toMatchObject({
      values: { reason: expect.stringContaining('The disk is full') },
    });
    save.mockImplementation(() => undefined);
    session.pin(session.listed()[0]?.id ?? '');
    session.store.flush();
    expect(session.store.problem.state()).toBeNull();
  });

  it('takes nothing but notes out of a file', () => {
    const { folders, notes, files, preferences } = firstNotes(NOW);
    const [note] = notes;
    const source = {
      ...JSON.parse(JSON.stringify({ folders, files, preferences })),
      notes: [note, { id: 7 }, null, { ...note, id: 'lost', folder: 'nowhere' }],
    };
    const read = readLibrary(JSON.stringify(source));
    expect(read?.notes.some(({ id }) => id === note?.id)).toBe(true);
    const known = new Set(read?.folders.map(({ id }) => id));
    expect(read?.notes.every(({ folder }) => known.has(folder))).toBe(true);
  });
});

describe('what a person does with notes', () => {
  it('leaves no empty note behind', () => {
    const session = start();
    const before = titles(session);
    session.create();
    expect(titles(session)).toHaveLength(before.length + 1);
    session.select(session.listed().at(-1)?.id ?? null);
    expect(titles(session)).toEqual(before);
  });

  it('keeps deleted notes for thirty days, and asks before one goes for good', () => {
    const store = memory();
    const session = start(store);
    const [note] = session.listed();
    if (!note) throw new Error('There is no note');
    session.remove(note.id);
    expect(session.listed().some(({ id }) => id === note.id)).toBe(false);
    session.go(TRASH);
    expect(session.listed().map(({ id }) => id)).toContain(note.id);
    session.remove(note.id);
    expect(session.view.state().dialog).toEqual({ kind: 'delete', note: note.id });
    expect(session.note(note.id)).toBeDefined();
    session.restore(note.id);
    expect(session.note(note.id)?.deleted).toBeUndefined();
    session.remove(note.id);
    session.store.flush();
    const has = (later: number): boolean =>
      openNotes(store, undefined, () => NOW + later)
        .state()
        .notes.some(({ id }) => id === note.id);
    expect(has(KEPT - DAY)).toBe(true);
    expect(has(KEPT + DAY)).toBe(false);
  });

  it('does not write in a deleted note', () => {
    const session = start();
    const [note] = session.listed();
    session.remove(note?.id ?? '');
    session.go(TRASH);
    session.select(note?.id ?? null);
    session.act(({ choice }) => ({ blocks: [], choice }));
    expect(session.note(note?.id)?.blocks).toEqual(note?.blocks);
  });

  it('moves notes to a new folder, and to the deleted ones with a folder that goes', () => {
    const session = start();
    const [note] = session.listed();
    session.addFolder('Winter', undefined, note?.id);
    const folder = session.note(note?.id)?.folder ?? '';
    expect(folder).not.toBe(note?.folder);
    session.go(folder);
    expect(session.listed().map(({ id }) => id)).toEqual([note?.id]);
    session.removeFolder(folder);
    expect(session.view.state().place).toBe(ALL);
    expect(session.note(note?.id)?.deleted).toBe(NOW);
    session.restore(note?.id ?? '');
    expect(session.note(note?.id)?.folder).toBe(FIRST_FOLDER);
  });

  it('finds, sorts and groups them', () => {
    const session = start();
    session.set({ query: 'yuzu' });
    expect(titles(session)).toContain('Yuzu Tea');
    expect(titles(session)).not.toContain('Walk on the Ridge');
    session.set({ query: '' });
    session.prefer({ sort: 'title', grouped: false });
    const rest = session
      .listed()
      .filter(({ pinned }) => !pinned)
      .map(titleOf);
    expect(rest).toEqual([...rest].toSorted((a, b) => a.localeCompare(b)));
  });

  it('goes round what it found in a note', () => {
    const session = start();
    session.create();
    type(session, 'tea and tea');
    session.set({ find: { query: 'TEA', at: 0 } });
    expect(session.hits()).toHaveLength(2);
    session.findNext(-1);
    expect(session.view.state().find?.at).toBe(1);
    session.findNext(1);
    expect(session.view.state().find?.at).toBe(0);
  });

  it('exports under a name that is no path, imports, and tells what went wrong', async () => {
    const host = hostOf({
      open: async () => [
        {
          name: 'a.md',
          mime: 'text/markdown',
          size: 9,
          data: textData('text/markdown', '# Привіт'),
        },
      ],
    });
    const session = start(memory(), host);
    await session.importTexts();
    expect(titles(session)).toContain('Привіт');
    session.create();
    type(session, '../a/b: c');
    await session.export('markdown');
    expect(host.save).toHaveBeenCalledWith(
      expect.stringMatching(/^[^/\\:]+\.md$/),
      expect.stringMatching(/^data:text\/markdown/),
    );
    const failing = start(memory(), hostOf({ save: () => Promise.reject(new Error('No room')) }));
    await failing.export('text');
    expect(failing.view.state().notice).toBe('No room');
  });
});

describe('locked notes', () => {
  beforeEach(() => void vi.useRealTimers());

  it('hide their text from the file, open with their password, and take changes', async () => {
    const store = memory();
    const session = start(store);
    session.create();
    type(session, 'Safe');
    const { note: id } = session.view.state();
    if (id === null) throw new Error('No note is open');
    session.writer()?.type(0, ' number 4711');
    await session.lock(id, 'yuzu');
    session.store.flush();
    expect(session.writer()).toBeNull();

    const again = start(store);
    again.select(id);
    expect(again.writer()).toBeNull();
    expect(await again.unlock(id, 'lemon')).toBe(false);
    expect(await again.unlock(id, 'yuzu')).toBe(true);
    again.writer()?.type(0, '!');
    await again.end();

    const last = start(store);
    last.select(id);
    await last.unlock(id, 'yuzu');
    expect(last.textAs('text')).toContain('4711!');
    last.removeLock(id);
    expect(last.note(id)?.sealed).toBeUndefined();
  }, 60_000);

  it('do not show their second line anywhere', async () => {
    const store = memory();
    const session = start(store);
    session.create();
    session.writer()?.type(0, 'Safe\nnumber 4711');
    const { note: id } = session.view.state();
    await session.lock(id ?? '', 'yuzu');
    session.store.flush();
    expect(store.text()).toContain('Safe');
    expect(store.text()).not.toContain('4711');
    session.set({ query: '4711' });
    expect(session.listed()).toEqual([]);
  }, 60_000);
});
