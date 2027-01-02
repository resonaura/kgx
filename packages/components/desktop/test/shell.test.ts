/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FRAME } from '@kgx/shell';
import { DesktopShell, type StorePort } from '../src/index.js';
import { createMemoryStore, createMockSystem, type MockSystem } from '../src/mocks/index.js';

const SCREEN = {
  id: 'one',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 30, bottom: 80, left: 0, right: 0 },
  scale: 2,
};
const TITLE = FRAME.title;

let stop: () => void;
let system: MockSystem;
let shell: DesktopShell;

function begin(store?: StorePort): void {
  system = createMockSystem({ content: () => null, startMs: 0, ...(store ? { store } : {}) });
  shell = new DesktopShell(system.ports, [SCREEN]);
  stop = shell.start();
}
const open = (app: string): number => {
  shell.open(app);
  vi.advanceTimersByTime(1);
  const { focused } = shell.state().desktop;
  if (focused === null) throw new Error(`${app} has no window`);
  return focused;
};
/** A window of a program that leaves its title to the shell. */
const framed = (): number => {
  const id = system.compositor.open({ appId: 'plain', title: 'Plain', width: 960, height: 600 });
  vi.advanceTimersByTime(1);
  return id;
};
const client = (id: number) => system.compositor.state().windows.find((one) => one.id === id);
const model = (id: number) => shell.state().desktop.windows[id];

beforeEach(() => {
  vi.useFakeTimers();
  begin();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('windows between the shell and the compositor', () => {
  it('starts a program, and shows that it is starting until it has a window', () => {
    shell.open('notes');
    expect(shell.state().starting).toEqual(['notes']);
    vi.advanceTimersByTime(1);
    expect(shell.state().starting).toEqual([]);
    expect(shell.state().desktop.apps).toEqual(['notes', 'files']);
  });

  it('opens one window however often a program is asked for while it starts', () => {
    shell.open('photos');
    shell.open('photos');
    vi.advanceTimersByTime(1000);
    const windows = Object.values(shell.state().desktop.windows);
    expect(windows.filter(({ app }) => app === 'photos')).toHaveLength(1);
  });

  it('leaves room for the title bar that it draws, and none where the program draws one', () => {
    const plain = framed();
    const rect = model(plain)?.rect;
    expect(client(plain)).toMatchObject({
      x: rect?.x,
      y: (rect?.y ?? 0) + TITLE,
      height: (rect?.height ?? 0) - TITLE,
    });
    const files = open('files');
    expect(client(files)).toMatchObject({ y: model(files)?.rect.y });
  });

  it('gives a snapped window its size at the compositor', () => {
    const id = framed();
    shell.command('left');
    expect(client(id)).toMatchObject({ x: 0, y: 30 + TITLE });
    expect(client(id)?.width).toBe(720);
  });

  it('takes a size that the program chose by itself, but not an answer that is on its way', () => {
    const id = framed();
    expect(model(id)?.rect.width).toBe(960);
    system.compositor.change(id, { width: 620 });
    expect(model(id)?.rect.width).toBe(960);
    vi.advanceTimersByTime(1000);
    system.compositor.change(id, { width: 630 });
    expect(model(id)?.rect.width).toBe(630);
  });

  it('follows the drags of a compositor that keeps them to itself frame by frame without stalling', () => {
    stop();
    system = createMockSystem({ content: () => null, startMs: 0 });
    const { wishes: _, ...windows } = system.ports.windows;
    shell = new DesktopShell({ ...system.ports, windows }, [SCREEN]);
    stop = shell.start();
    const id = open('files');
    const start = model(id)!.rect;
    for (let step = 1; step <= 5; step++) {
      vi.advanceTimersByTime(16);
      system.compositor.change(id, { x: start.x + step * 15, y: start.y + step * 10 });
      expect(model(id)?.rect.x).toBe(start.x + step * 15);
      expect(model(id)?.rect.y).toBe(start.y + step * 10);
    }
  });

  it('keeps the drag while programs do things, and catches up after it', () => {
    const id = open('notes');
    const from = { x: 500, y: 200 };
    const drag = { from, to: { x: 600, y: 260 }, alt: false, free: true };
    shell.drag(id, { phase: 'start', ...drag });
    shell.drag(id, { phase: 'move', ...drag });
    const held = model(id)?.rect;
    system.compositor.open({ appId: 'clock', width: 300, height: 200 });
    expect(Object.keys(shell.state().desktop.windows)).toHaveLength(1);
    shell.drag(id, { phase: 'end', ...drag });
    expect(model(id)?.rect).toEqual(held);
    expect(Object.keys(shell.state().desktop.windows)).toHaveLength(2);
  });

  it('takes a window that rests at the side to the next desktop', () => {
    const id = open('notes');
    shell.act((state) => ({ ...state }));
    shell.command('overview');
    shell.command('overview');
    const before = shell.state().desktop;
    const [first] = before.spaces;
    shell.act((state) => ({
      ...state,
      spaces: [...state.spaces, { ...state.spaces[0]!, id: 'second' }],
    }));
    const drag = { from: { x: 500, y: 200 }, to: { x: 1439, y: 400 }, alt: false, free: false };
    shell.drag(id, { phase: 'start', ...drag });
    shell.drag(id, { phase: 'move', ...drag });
    vi.advanceTimersByTime(1000);
    shell.drag(id, { phase: 'cancel', ...drag });
    expect(first?.id).not.toBe('second');
    expect(model(id)?.space).toBe('second');
  });

  it('closes a window without ending its program, and opens a new one when it is asked for', () => {
    const id = open('notes');
    shell.command('close');
    expect(model(id)).toBeUndefined();
    expect(shell.state().desktop.apps).toEqual(['notes', 'files']);
    expect(open('notes')).not.toBe(id);
    shell.command('quit');
    expect(shell.state().desktop).toMatchObject({ apps: ['files'], windows: {} });
  });
});

describe('the keys of the compositor', () => {
  it('switches programs while the key is held', () => {
    open('notes');
    open('files');
    expect(system.compositor.press('super-tab')).toBe(true);
    expect(shell.state().switching).toBe('notes');
    system.compositor.release();
    expect(shell.state()).toMatchObject({ switching: null, desktop: { apps: ['notes', 'files'] } });
  });

  it('listens to the new keys once the person has changed them', () => {
    shell.wish({ keys: { launchpad: ['super-l'] } });
    expect(system.compositor.press('f4')).toBe(false);
    system.compositor.press('super-l');
    expect(shell.state().view).toBe('launchpad');
  });
});

describe('services', () => {
  it('shows a new notification, but not in Focus', () => {
    const id = system.notify({ appId: 'clock', title: 'Tea' });
    expect(shell.state().banners).toEqual([id]);
    shell.dropBanner(id);
    shell.wish({ quiet: true });
    system.notify({ appId: 'clock', title: 'Rice' });
    expect(shell.state().banners).toEqual([]);
    expect(system.ports.notifications.state()).toHaveLength(2);
  });

  it('shows the level for a moment after a key', () => {
    system.compositor.press('audiovolumeup');
    expect(shell.state().level).toBe('volume');
    expect(system.ports.sound.state().volume).toBe(61);
    vi.advanceTimersByTime(2000);
    expect(shell.state().level).toBeNull();
  });

  it('asks before it ends the session', () => {
    stop();
    const ends: string[] = [];
    system = createMockSystem({ content: () => null, onEnd: (how) => ends.push(how) });
    shell = new DesktopShell(system.ports, [SCREEN]);
    stop = shell.start();
    shell.leaveSession('restart');
    expect(ends).toEqual([]);
    expect(shell.state().asking).toBe('restart');
    shell.leaveSession('restart', true);
    shell.leaveSession('lock');
    expect(ends).toEqual(['restart', 'lock']);
  });
});

describe('the next session', () => {
  it('has the wishes, starts the programs and puts their windows where they were', () => {
    stop();
    const store = createMemoryStore();
    begin(store);
    const id = open('notes');
    shell.command('right');
    shell.wish({ dark: true, wallpaper: 'sea' });
    const { rect } = model(id) ?? {};
    stop();
    begin(store);
    vi.advanceTimersByTime(1);
    const [window] = Object.values(shell.state().desktop.windows);
    expect(shell.state().wishes).toMatchObject({ dark: true, wallpaper: 'sea' });
    expect(window).toMatchObject({ app: 'notes', zone: 'right', rect });
  });

  it('begins afresh where what was saved is damaged', () => {
    stop();
    begin({ load: () => '{"desktop":"nonsense","wishes":{"dock":7}}', save: () => undefined });
    expect(shell.state().desktop.spaces).toHaveLength(1);
    expect(shell.state().wishes.dock.tile).toBe(56);
  });
});

it('captures navigation only inside Command-Tab, cancels and restores minimized windows', () => {
  // With the keys of a Ctrl keyboard, Super-Right is a command of its own and not navigation.
  shell.wish({ keyboard: 'command' });
  const notes = open('notes');
  shell.command('minimize');
  open('files');
  const { press, release } = system.compositor;
  expect(press('super-right')).toBe(false);
  press('super-tab');
  expect(shell.state().switching).toBe('notes');
  press('super-right');
  expect(shell.state().switching).toBe('files');
  press('shift-super-tab');
  expect(shell.state().switching).toBe('notes');
  expect(press('super-escape')).toBe(true);
  release();
  expect(model(notes)?.minimized).toBe(true);
  expect(press('super-right')).toBe(false);
  press('super-tab');
  release();
  expect(shell.state().desktop.focused).toBe(notes);
  expect(model(notes)?.minimized).toBe(false);
});
