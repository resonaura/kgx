/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostKeyEvent } from '@kgx/host';
import { mizu } from '@kgx/theme-mizu';
import { KeyStyleScope, KgxUiProvider, type MenuEntry } from '@kgx/ui';
import { createPageTerminal, type ShellDisk } from '../src/mocks/index.js';
import {
  TerminalApp,
  terminalMenus,
  TerminalSession,
  TerminalWindow,
  type Pty,
  type PtyEnd,
  type PtyOptions,
} from '../src/programs/index.js';
import { windowKey } from '../src/programs/terminal/menus.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const pause = (ms = 30): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A shell that only notes what comes to it. */
function fakePort() {
  const opened: {
    options: PtyOptions;
    sent: string;
    ended: boolean;
    name: string | null;
    finish: (end: PtyEnd) => void;
  }[] = [];
  const copy = vi.fn();
  return {
    opened,
    copy,
    link: vi.fn(),
    home: '/home/yuzu',
    open: (options: PtyOptions): Pty => {
      let resolve: (end: PtyEnd) => void = () => undefined;
      const promise = new Promise<PtyEnd>((settle) => {
        resolve = settle;
      });
      const shell = {
        options,
        sent: '',
        ended: false,
        name: null as string | null,
        finish: resolve,
      };
      opened.push(shell);
      return {
        write: (data) => void (shell.sent += data),
        resize: () => undefined,
        end: () => void (shell.ended = true),
        busy: () => Promise.resolve(shell.name),
        folder: () => Promise.resolve('/home/yuzu/Music'),
        done: promise,
      };
    },
  };
}
const key = (keys: string): HostKeyEvent => {
  const parts = keys.split('-');
  return {
    key: parts.at(-1) ?? '',
    ctrlKey: parts.includes('ctrl'),
    shiftKey: parts.includes('shift'),
    altKey: parts.includes('alt'),
    metaKey: parts.includes('cmd'),
    target: null,
    currentTarget: null,
    preventDefault: () => undefined,
    stopPropagation: () => undefined,
  };
};

describe('the windows of the terminal', () => {
  it('begins a tab beside the last one, in its folder, and goes with the last tab', async () => {
    const port = fakePort();
    const window = new TerminalWindow(new TerminalSession(port));
    const empty = vi.fn();
    window.onEmpty = empty;
    const first = window.add();
    await window.addBeside();
    expect(port.opened[1]?.options.folder).toBe('/home/yuzu/Music');
    window.step(1);
    expect(window.active).toBe(first);
    window.move(first.id, 1);
    expect(window.state.state().tabs.map(({ id }) => id)).toEqual([2, 1]);
    port.opened[0]?.finish({ code: 0 });
    await pause();
    expect(window.state.state()).toMatchObject({ active: 2 });
    port.opened[1]?.finish({ code: 2 });
    await pause();
    // What went wrong stays to be read, and Return begins anew.
    expect(window.active?.screen.text()).toContain('Ended with code 2');
    window.active?.screen.type('\r');
    expect(port.opened).toHaveLength(3);
    expect(empty).not.toHaveBeenCalled();
    window.remove(2);
    expect(port.opened[2]?.ended).toBe(true);
    expect(empty).toHaveBeenCalledOnce();
  });

  it('takes Control only with Shift, and leaves the rest to the programs', () => {
    const port = fakePort();
    const session = new TerminalSession(port);
    const window = new TerminalWindow(session);
    window.add();
    const taken = (keys: string, style: 'command' | 'control'): boolean =>
      windowKey(key(keys), style, window, {});
    for (const keys of ['ctrl-c', 'ctrl-t', 'ctrl-w', 'ctrl-n', 'ctrl-a', 'alt-b', 'alt-1'])
      expect([keys, taken(keys, 'control')]).toEqual([keys, false]);
    for (const keys of ['ctrl-c', 'ctrl-t', 'ctrl-w', 'ctrl--', 'ctrl-0', 'alt-1'])
      expect([keys, taken(keys, 'command')]).toEqual([keys, false]);
    expect(taken('ctrl-shift-T', 'control')).toBe(true);
    expect(taken('cmd-t', 'command')).toBe(true);
    expect(taken('ctrl-+', 'control')).toBe(true);
    expect(session.wishes.state().size).toBe(14);
    expect(taken('cmd-0', 'command')).toBe(true);
    expect(session.wishes.state().size).toBe(13);
  });

  it('keeps the wishes, and nothing that it cannot read', () => {
    let kept: string | null = '{"size":900,"colours":"grove","caret":"star","confirm":false}';
    const store = { load: () => kept, save: (text: string) => void (kept = text) };
    const session = new TerminalSession(fakePort(), store);
    expect(session.wishes.state()).toMatchObject({
      size: 13,
      colours: 'grove',
      caret: 'block',
      confirm: false,
    });
    session.change({ altIsMeta: true });
    expect(new TerminalSession(fakePort(), store).wishes.state().altIsMeta).toBe(true);
  });
});

describe('the program', () => {
  let unmount = (): void => undefined;
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  });
  afterEach(() => {
    unmount();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('gives the keys away with its window, and takes them back', async () => {
    const window = new TerminalWindow(new TerminalSession(fakePort()));
    window.add();
    const parent = document.createElement('div');
    document.body.append(parent);
    const root = createRoot(parent);
    unmount = () => act(() => root.unmount());
    const show = (active: boolean) =>
      act(async () => {
        root.render(
          <KgxUiProvider design={mizu} mode="dark">
            <TerminalApp window={{ width: 640, height: 400, controls: { active } }} tabs={window} />
          </KgxUiProvider>,
        );
        await pause();
      });
    const settle = () => act(async () => pause());
    await show(false);
    const field = parent.querySelector('textarea');
    expect(document.activeElement).not.toBe(field);
    await show(true);
    await settle();
    expect(document.activeElement).toBe(field);
    await show(false);
    expect(document.activeElement).not.toBe(field);
  });

  it('types, interrupts, and asks before something that runs is ended', async () => {
    const port = fakePort();
    const session = new TerminalSession(port);
    const window = new TerminalWindow(session);
    window.add();
    const parent = document.createElement('div');
    document.body.append(parent);
    const root = createRoot(parent);
    unmount = () => act(() => root.unmount());
    await act(async () => {
      root.render(
        <KgxUiProvider design={mizu} mode="dark">
          <KeyStyleScope style="control">
            <TerminalApp window={{ width: 640, height: 400 }} tabs={window} />
          </KeyStyleScope>
        </KgxUiProvider>,
      );
      await pause();
    });
    const field = parent.querySelector('textarea');
    if (!field) throw new Error('There is no field.');
    const press = async (init: KeyboardEventInit): Promise<boolean> => {
      const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      await act(async () => {
        field.dispatchEvent(event);
        await pause();
      });
      return event.defaultPrevented;
    };
    const [shell] = port.opened;
    expect(await press({ key: 'c', ctrlKey: true })).toBe(true);
    expect(await press({ key: 'ArrowUp' })).toBe(true);
    // Letters are left to the field, which knows of methods that compose them.
    expect(await press({ key: 'a' })).toBe(false);
    expect(shell?.sent).toBe('\x03\x1b[A');

    const bar = (label: string): Exclude<MenuEntry, 'separator'> => {
      for (const { items } of terminalMenus(session, {}, 'control'))
        for (const item of items)
          if (item !== 'separator' && 'label' in item && item.label === label) return item;
      throw new Error(label);
    };
    expect(bar('New Tab')).toMatchObject({ shortcut: '⇧⌘T', disabled: false });
    if (shell) shell.name = 'vim';
    await press({ key: 'W', ctrlKey: true, shiftKey: true });
    expect(document.body.textContent).toContain('vim');
    expect(shell?.ended).toBe(false);
    const close = [...document.querySelectorAll('button')].find(
      (one) => one.textContent === 'Close',
    );
    await act(async () => {
      close?.click();
      await pause();
    });
    expect(shell?.ended).toBe(true);
    expect(window.state.state().tabs).toHaveLength(0);
  });
});

/** Colours, places and titles among the letters. */
const MARKS = new RegExp(
  `${String.fromCharCode(27)}(\\][^${String.fromCharCode(7)}]*.|\\[[0-9;?]*[A-Za-z])`,
  'g',
);

describe('the shell of a page', () => {
  function shell(disk?: ShellDisk) {
    let out = '';
    const pty = createPageTerminal(disk).open({
      cols: 60,
      rows: 20,
      onData: (data) => void (out += String(data)),
    });
    return {
      pty,
      run: async (keys: string): Promise<string> => {
        out = '';
        pty.write(keys);
        await pause(20);
        return out.replace(MARKS, '');
      },
    };
  }
  const files = new Map([['/home/a b.txt', 'tea\n']]);
  const disk: ShellDisk = {
    home: '/home',
    list: () =>
      Promise.resolve([...files.keys()].map((path) => ({ name: path.slice(6), kind: 'file' }))),
    stat: (path) => Promise.resolve(path === '/home' ? { kind: 'folder' } : null),
    read: (path) => Promise.resolve(files.get(path) ?? 'none'),
    write: (path, text) => Promise.resolve(files.set(path, text)),
    makeFolder: () => Promise.resolve(),
    move: () => Promise.resolve(),
    copy: () => Promise.resolve(),
    trash: () => Promise.resolve(),
  };

  it('works on the disk, completes names and edits its line', async () => {
    const { run } = shell(disk);
    expect(await run('cat a\t\r')).toContain('tea');
    await run('echo "one  two" > b.txt\r');
    expect(files.get('/home/b.txt')).toBe('one  two\n');
    expect(await run('ho wrong\x17\x7f\x7f\x7fecho x\x01\x05y\r')).toContain('\nxy');
    expect(await run('\x1b[A\r')).toContain('\nxy');
    expect(await run('nothing\r')).toContain('no such command');
  });

  it('interrupts what runs, and ends', async () => {
    const { pty, run } = shell();
    await run('sleep 60\r');
    expect(await pty.busy?.()).toBe('sleep');
    expect(await run('\x03')).toContain('^C');
    expect(await pty.busy?.()).toBeNull();
    await run('monitor\r');
    expect(await run('\x1b[B')).toContain('Files');
    await run('q');
    expect(await pty.busy?.()).toBeNull();
    await run('\x04');
    expect(await pty.done).toEqual({ code: 0 });
  });
});
