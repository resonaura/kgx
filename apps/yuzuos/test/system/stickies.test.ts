/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { createValue } from '@kgx/desktop';
import { createMemoryStore } from '@kgx/desktop/mocks';
import { NO_STICKIES, openStickies, StickiesSession } from '@kgx/desktop/programs';
import type { ClientWindowState, Compositor } from '@kgx/spaces';
import type { IpcMessage, Plain } from '@kgx/yuzu-host';
import type { ShownWindow } from '@kgx/yuzu-host/program';
import { createSystemWindowsPort } from '../../src/apps/windows.js';
import { createPapers, NoteWindows, STICKIES } from '../../src/programs/stickies.js';

/** The line between the shell and its programs. */
function line() {
  const listeners = new Set<(message: IpcMessage) => void>();
  const tell = (from: string, data: Plain): void => {
    for (const listener of listeners) listener({ from, topic: 'yuzu.stickies.v1', data });
  };
  return {
    tell,
    on: (_topic: string, listener: (message: IpcMessage) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    send: vi.fn(async (_to: string, _topic: string, data: Plain) => {
      tell(STICKIES, data);
      return true;
    }),
  };
}

const windowOf = (id: number, title: string, appId = STICKIES): ClientWindowState => ({
  id,
  kind: 'wayland',
  title,
  appId,
  x: 0,
  y: 0,
  width: 260,
  height: 220,
  focused: false,
  minimized: false,
  maximized: false,
  fullscreen: false,
  wantsFrame: true,
});

function shell(first: readonly ClientWindowState[]) {
  const ipc = line();
  const papers = createPapers(ipc);
  const windows = createValue({ windows: first });
  const compositor = { state: windows.state, subscribe: windows.subscribe };
  const port = createSystemWindowsPort({
    compositor: compositor as Compositor,
    programs: () => [],
    owner: (appId) => appId ?? '',
    ownerOf: ({ appId }) => appId ?? '',
    papers,
  });
  const read = (id: number) => port.state().windows.find((one) => one.id === id);
  return {
    ipc,
    papers,
    port,
    read,
    set: (next: readonly ClientWindowState[]) => windows.set(() => ({ windows: next })),
  };
}

describe('the notes on the desktop, in the shell', () => {
  it('are pieces of paper that stay in front and lie in a row where they ask', () => {
    const { ipc, port, read } = shell([windowOf(1, 'Milk'), windowOf(2, 'Milk', 'other')]);
    const heard = vi.fn();
    const stop = port.subscribe(heard);
    expect(read(1)).toMatchObject({ note: true, wantsFrame: false });
    ipc.tell(STICKIES, [{ title: 'Milk', above: true, row: { turn: 3, at: 1 } }]);
    expect(heard).toHaveBeenCalledOnce();
    expect(read(1)).toMatchObject({ above: true, row: { turn: 3, at: 1 } });
    expect(read(2)).toEqual(windowOf(2, 'Milk', 'other'));
    stop();
    ipc.tell(STICKIES, []);
    expect(heard).toHaveBeenCalledOnce();
  });

  it('stay as they were while their title changes', () => {
    const { ipc, read, set } = shell([windowOf(1, 'Milk')]);
    ipc.tell(STICKIES, [{ title: 'Milk', above: true }]);
    expect(read(1)?.above).toBe(true);
    ipc.tell(STICKIES, [{ title: 'Milk and tea', above: true }]);
    expect(read(1)?.above).toBe(true);
    set([windowOf(1, 'Milk and tea')]);
    expect(read(1)?.above).toBe(true);
    ipc.tell(STICKIES, [{ title: 'Milk and tea', above: false }]);
    expect(read(1)?.above).toBeUndefined();
  });

  it('are asked of nobody else, and nonsense is passed over', () => {
    const { ipc, papers, read } = shell([windowOf(1, 'Milk')]);
    ipc.tell('com.example.stranger', [{ title: 'Milk', above: true }]);
    ipc.tell(STICKIES, 'nonsense');
    ipc.tell(STICKIES, [null, { above: true }, { title: 'Milk', above: 1, row: { turn: -1 } }]);
    expect(read(1)).toEqual({ ...windowOf(1, 'Milk'), wantsFrame: false, note: true });
    papers.stop();
    ipc.tell(STICKIES, [{ title: 'Milk', above: true }]);
    expect(read(1)?.above).toBeUndefined();
  });
});

describe('the windows of the program', () => {
  const start = () => {
    const ipc = line();
    const opened: { title: string; close: () => void; renamed: string[] }[] = [];
    const open = (title: string): ShownWindow => {
      const gone = new Set<() => void>();
      const renamed: string[] = [];
      const close = (): void => gone.forEach((listener) => listener());
      opened.push({ title, close, renamed });
      const host = { window: { setTitle: async (next: string) => void renamed.push(next) } };
      return {
        host: host as ShownWindow['host'],
        focus: () => undefined,
        close,
        onClose: (listener) => {
          gone.add(listener);
          return () => void gone.delete(listener);
        },
      };
    };
    const session = new StickiesSession(
      openStickies(createMemoryStore(), () => NO_STICKIES),
      {
        ask: async () => 'delete',
        open: async () => [],
        save: async () => true,
        copy: () => undefined,
        openLink: () => undefined,
        shrink: async () => '',
        panel: () => undefined,
      },
      () => ['en-US'],
    );
    const windows = new NoteWindows({
      session,
      ipc,
      open: ({ title }) => open(title),
      report: (error) => {
        throw error;
      },
    });
    const stop = windows.start();
    return { ipc, opened, open, session, windows, stop };
  };

  it('open with the notes, are named after them and go with them', async () => {
    const { opened, session, ipc } = start();
    session.show();
    expect(opened.map(({ title }) => title)).toEqual(['Untitled']);
    session.change({ above: true });
    expect(ipc.send).toHaveBeenLastCalledWith('shell', 'yuzu.stickies.v1', [
      { title: 'Untitled', above: true },
    ]);
    await session.close();
    expect(session.library.stickies).toEqual([]);
    expect(session.windows()).toEqual([]);
  });

  it('wait for the next time when the person closes them by the shell', () => {
    const { opened, session } = start();
    session.show();
    opened[0]?.close();
    expect(session.windows()).toEqual([]);
    expect(session.library.stickies).toHaveLength(1);
    session.show();
    expect(opened).toHaveLength(2);
  });

  it('keep the window of the letters in front, and one of it', () => {
    const { ipc, open, opened, windows } = start();
    windows.panel('Fonts', () => open('Fonts'));
    windows.panel('Fonts', () => open('Fonts'));
    expect(opened).toHaveLength(1);
    expect(ipc.send).toHaveBeenLastCalledWith('shell', 'yuzu.stickies.v1', [
      { title: 'Fonts', above: true },
    ]);
    opened[0]?.close();
    expect(ipc.send).toHaveBeenLastCalledWith('shell', 'yuzu.stickies.v1', []);
  });
});
