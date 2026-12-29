/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { createMemoryStore } from '../../src/mocks/system.js';
import { dataText } from '../../src/programs/notes/host.js';
import { EMPTY } from '../../src/programs/notes/library/types.js';
import { insertText } from '../../src/programs/notes/text/edit.js';
import { textBlock } from '../../src/programs/notes/text/types.js';
import { titlesOf } from '../../src/programs/stickies/library/change.js';
import { intoNotes } from '../../src/programs/stickies/library/notes.js';
import { openStickies, readStickies } from '../../src/programs/stickies/library/store.js';
import { NO_STICKIES } from '../../src/programs/stickies/library/types.js';
import { StickiesSession, type StickiesHost } from '../../src/programs/stickies/session.js';

const text = (words: string) => [textBlock('body', [{ text: words, marks: {} }])];

function start(answer: string | null = null) {
  const kept = createMemoryStore();
  const saved: { name: string; text: string }[] = [];
  const ask = vi.fn(async () => answer);
  const host: StickiesHost = {
    ask,
    open: async () => [{ name: 'list.md', data: 'data:text/plain,- one%0A- two' }],
    save: async (name, data) => {
      saved.push({ name, text: dataText(data) });
      return true;
    },
    copy: () => undefined,
    openLink: () => undefined,
    shrink: async () => 'data:image/webp;base64,AAAA',
    panel: () => undefined,
  };
  let now = 1000;
  const session = new StickiesSession(
    openStickies(kept, () => NO_STICKIES),
    host,
    () => ['en-US'],
    () => (now += 1),
  );
  return { session, saved, kept, ask };
}

describe('the notes on the desktop', () => {
  it('has one to write in where there are none, and brings back those that were put away', () => {
    const { session } = start();
    session.show();
    expect(session.windows()).toMatchObject([{ title: 'Untitled', above: false, rolled: false }]);
    session.create(text('Second'));
    session.away();
    expect(session.windows()).toEqual([]);
    session.show();
    expect(session.windows().map(({ title }) => title)).toEqual(['Untitled', 'Second']);
  });

  it('gives each window a title that no other has', () => {
    const { session } = start();
    for (const words of ['Milk', 'Milk', 'Milk 2', '']) session.create(text(words));
    const titles = [...titlesOf(session.library, 'Untitled').values()];
    expect(titles).toEqual(['Milk', 'Milk 2', 'Milk 2 2', 'Untitled']);
  });

  it('asks before a note with something in it goes, and not of an empty one', async () => {
    for (const [answer, left, files] of [
      ['cancel', 1, 0],
      [null, 1, 0],
      ['delete', 0, 0],
      ['save', 0, 1],
    ] as const) {
      const { session, saved, ask } = start(answer);
      const id = session.create(text('a/b'));
      await session.close(id);
      expect(ask).toHaveBeenCalledOnce();
      expect(session.library.stickies).toHaveLength(left);
      expect(session.view.state().shown).toHaveLength(left);
      expect(saved).toHaveLength(files);
      if (files) expect(saved[0]).toMatchObject({ name: 'a b.md' });
    }
    const { session, ask } = start();
    await session.close(session.create());
    expect(ask).not.toHaveBeenCalled();
    expect(session.library.stickies).toEqual([]);
  });

  it('keeps a note that the person did not save after all', async () => {
    const { session } = start('save');
    const id = session.create(text('stay'));
    vi.spyOn(session.host, 'save').mockResolvedValue(false);
    await session.close(id);
    expect(session.library.stickies).toHaveLength(1);
  });

  it('writes, colors and rolls the note that had the keyboard last, and keeps it', async () => {
    const { session, kept } = start();
    const one = session.create();
    session.create();
    session.activate(one);
    session.act((draft) => insertText(draft, 'Hello'));
    session.paint('green');
    session.change({ above: true, width: 5, height: 9000 });
    session.roll();
    await session.store.flush();
    expect(readStickies(kept.load() ?? '')?.stickies).toMatchObject([
      { paper: 'green', above: true, rolled: true, width: 140, height: 1400 },
      { paper: 'yellow', above: false, rolled: false },
    ]);
    expect(session.windows()[0]).toMatchObject({ title: 'Hello', above: true, rolled: true });
    session.likeThis();
    session.create();
    expect(session.library.stickies.at(-1)).toMatchObject({ paper: 'green', rolled: false });
  });

  it('arranges by color, content and date, each time anew', () => {
    const { session } = start();
    const [b, a] = [session.create(text('beta 10')), session.create(text('beta 9'))];
    session.change({ paper: 'gray' }, b);
    const places = (): unknown => {
      const windows = session.windows();
      return [b, a].map((id) => windows.find((one) => one.id === id)?.row?.at);
    };
    session.arrange('content');
    const first = session.view.state().row?.turn ?? 0;
    expect(places()).toEqual([1, 0]);
    session.arrange('paper');
    expect(places()).toEqual([5, 0]);
    session.arrange('date');
    expect(places()).toEqual([1, 0]);
    session.arrange('place');
    expect(places()).toEqual([0, 0]);
    expect(session.view.state().row?.turn).toBeGreaterThan(first);
  });

  it('takes pictures and texts, and lets go of pictures with their note', async () => {
    const { session } = start('delete');
    const id = session.create();
    await session.attach(id, [{ name: 'cat.png', bytes: new Uint8Array([1]) }]);
    expect(Object.values(session.library.files)).toMatchObject([
      { name: 'cat.png', mime: 'image/webp' },
    ]);
    await session.importTexts();
    expect(session.sticky()?.blocks).toMatchObject([{ kind: 'dash' }, { kind: 'dash' }]);
    await session.close(id);
    expect(session.library.files).toEqual({});
  });

  it('copies into Notes: a folder for each color, with the pictures', async () => {
    const { session } = start();
    const id = session.create(text('Trip'));
    await session.attach(id, [{ name: 'cat.png', bytes: new Uint8Array([1]) }]);
    session.create();
    session.create(text('Blue one'));
    session.paint('blue');
    const notes = intoNotes(EMPTY, session.library, session.t);
    const made = notes.folders.slice(EMPTY.folders.length);
    expect(made.map(({ name }) => name)).toEqual(['Stickies — Yellow', 'Stickies — Blue']);
    expect(notes.notes.map(({ folder }) => folder)).toEqual(made.map(({ id: own }) => own));
    const [file] = Object.keys(notes.files);
    expect(notes.notes[0]?.blocks.at(-1)?.type === 'text' || file).toBeTruthy();
    expect(notes.notes[0]?.blocks).toContainEqual(expect.objectContaining({ type: 'file', file }));
    expect(session.library.files[file ?? '']).toBeUndefined();
  });

  it('leaves alone what it cannot read', () => {
    expect(readStickies('{"other":1}')).toBeNull();
    expect(readStickies('no')).toBeNull();
    expect(
      readStickies('{"stickies":[{"id":"a","blocks":[],"paper":"red"},{"id":"b"},7]}'),
    ).toMatchObject({ stickies: [{ id: 'a', paper: 'yellow' }], files: {} });
  });
});
