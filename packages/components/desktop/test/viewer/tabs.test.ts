/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { encodePng } from '../../src/programs/media/png.js';
import type { MediaBridge, MediaEntry } from '../../src/programs/media/types.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';

const picture = encodePng(new Uint8Array(4 * 4 * 4).fill(90), 4, 4);

function viewer(names: readonly string[]) {
  const files = new Map(names.map((name) => [`Pictures/${name}`, picture]));
  const bridge: MediaBridge = {
    read: async (id) => files.get(id) ?? Promise.reject(new Error(`There is no ${id}.`)),
    write: async (id, bytes) => void files.set(id, bytes),
    list: async () =>
      [...files.keys()].map((id): MediaEntry => ({ id, name: id.slice(9), kind: 'image' })),
  };
  return { files, session: new ViewerSession(bridge) };
}
const names = ({ tabs, tab, name }: ReturnType<ViewerSession['state']>): readonly string[] =>
  tabs.map((one) => (one.id === tab ? `[${name}]` : one.name));

describe('the tabs of Viewer', () => {
  it('opens each file in its own, and shows one that is open where it is', async () => {
    const { session } = viewer(['a.png', 'b.png', 'c.png']);
    await session.openFiles(['Pictures/a.png', 'Pictures/b.png']);
    expect(names(session.state())).toEqual(['a.png', '[b.png]']);
    await session.openFiles(['Pictures/a.png']);
    expect(names(session.state())).toEqual(['[a.png]', 'b.png']);
  });

  it('gives up the picture that it showed by itself, but not one with changes', async () => {
    const { session } = viewer(['a.png', 'b.png', 'c.png']);
    const [, asked] = [session.ensureOpened(), session.openFiles(['Pictures/b.png'])];
    await asked;
    expect(names(session.state())).toEqual(['[b.png]']);
    const { session: other } = viewer(['a.png', 'b.png']);
    await other.ensureOpened();
    other.selectPreset('noir');
    await other.openFiles(['Pictures/b.png']);
    expect(names(other.state())).toEqual(['a.png', '[b.png]']);
    expect(other.state().leaving).toBe(false);
  });

  it('keeps the changes of each, and the way back from them', async () => {
    const { session } = viewer(['a.png', 'b.png']);
    await session.openFiles(['Pictures/a.png']);
    session.selectPreset('noir');
    await session.openFiles(['Pictures/b.png']);
    expect(session.state()).toMatchObject({ dirty: false, canUndo: false });
    await session.stepTab(1);
    expect(session.state()).toMatchObject({ name: 'a.png', dirty: true, canUndo: true });
    expect(session.state().photoEdit.preset).toBe('noir');
    session.undo();
    expect(session.state().photoEdit.preset).toBe('original');
  });

  it('asks before a tab with changes closes, and then shows the one beside it', async () => {
    const { session } = viewer(['a.png', 'b.png']);
    await session.openFiles(['Pictures/a.png', 'Pictures/b.png']);
    session.selectPreset('noir');
    await session.closeTab();
    expect(session.state().leaving).toBe(true);
    await session.leave('stay');
    expect(session.state().tabs).toHaveLength(2);
    await session.closeTab();
    await session.leave('drop');
    await vi.waitFor(() => expect(names(session.state())).toEqual(['[a.png]']));
    await session.closeTab();
    expect(session.state().tabs).toHaveLength(1);
  });

  it('asks about every tab with changes before the window goes', async () => {
    const { session } = viewer(['a.png', 'b.png', 'c.png']);
    for (const name of ['a.png', 'b.png', 'c.png']) {
      await session.openFiles([`Pictures/${name}`]);
      if (name !== 'b.png') session.selectPreset('noir');
    }
    const closed = vi.fn();
    await session.whenAllKept(closed);
    expect(session.state()).toMatchObject({ name: 'c.png', leaving: true });
    await session.leave('drop');
    expect(session.state()).toMatchObject({ name: 'a.png', leaving: true });
    expect(closed).not.toHaveBeenCalled();
    await session.leave('drop');
    expect(closed).toHaveBeenCalledOnce();
  });

  it('saves the changes of all of them in copies when the program ends', async () => {
    const { session, files } = viewer(['a.png', 'b.png']);
    for (const name of ['a.png', 'b.png']) {
      await session.openFiles([`Pictures/${name}`]);
      session.selectPreset('noir');
    }
    await session.keep();
    expect([...files.keys()]).toEqual(
      expect.arrayContaining(['Pictures/a (edited).png', 'Pictures/b (edited).png']),
    );
    expect(files.get('Pictures/a.png')).toBe(picture);
  });

  it('begins a new one with the files beside this one', async () => {
    const { session } = viewer(['a.png', 'b.png']);
    await session.openFiles(['Pictures/a.png']);
    await session.newTab();
    expect(session.state()).toMatchObject({ activeId: null, contactSheet: true });
    const [, second] = session.state().siblings;
    if (second) await session.openEntry(second);
    expect(names(session.state())).toEqual(['a.png', '[b.png]']);
  });
});
