/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  addSpace,
  assignApp,
  closeWindow,
  createDesktop,
  divide,
  enterFull,
  enterSplit,
  EVERYWHERE,
  focusWindow,
  leaveFull,
  loadDesktop,
  moveSpace,
  moveToSpace,
  openWindow,
  removeSpace,
  renameSpace,
  runCommand,
  saveDesktop,
  savedApps,
  setScreens,
  setSeparate,
  setTiled,
  snapWindow,
  spaceTitle,
  stepSpace,
  switchSpace,
  windowsOn,
  type DesktopState,
} from '../src/index.js';
import { desk, ONE, open, rectOf, TWO } from './desk.js';

const ids = (state: DesktopState) => state.spaces.map(({ id }) => id);
const at = (state: DesktopState, index: number) => ids(state)[index] ?? '';
const two = (apps: readonly string[] = []) => open(addSpace(desk(), 'one'), apps);

describe('desktops', () => {
  it('are added, named and put in order', () => {
    let state = addSpace(two(), 'one');
    state = renameSpace(state, at(state, 2), ' Work ');
    expect(state.spaces.map(({ id }) => spaceTitle(state, id))).toEqual([
      'Desktop 1',
      'Desktop 2',
      'Work',
    ]);
    state = moveSpace(state, 'space-3', 0);
    expect(ids(state)).toEqual(['space-3', 'space-1', 'space-2']);
    expect(state.current.one).toBe('space-1');
  });

  it('stop at sixteen, and the last one stays', () => {
    let state = desk();
    for (let count = 0; count < 30; count += 1) state = addSpace(state, 'one');
    expect(state.spaces).toHaveLength(16);
    const one = desk();
    expect(removeSpace(one, at(one, 0))).toBe(one);
  });

  it('give their windows to the one beside when they go', () => {
    let state = two(['notes']);
    state = open(switchSpace(state, at(state, 1)), ['mail']);
    state = removeSpace(state, at(state, 1));
    expect(state.windows[2]?.space).toBe('space-1');
    expect(state).toMatchObject({ current: { one: 'space-1' }, focused: 2 });
  });

  it('do not go around the end, and remember the window in front', () => {
    let state = two(['notes', 'mail']);
    expect(stepSpace(state, 'one', -1)).toBe(state);
    state = stepSpace(state, 'one', 1);
    expect(state).toMatchObject({ focused: null, current: { one: 'space-2' } });
    expect(windowsOn(state, 'one')).toEqual([]);
    expect(stepSpace(state, 'one', -1).focused).toBe(2);
  });

  it('follow a program to the desktop of its window', () => {
    const state = stepSpace(two(['notes']), 'one', 1);
    expect(focusWindow(state, 1).current.one).toBe('space-1');
  });

  it('show a pinned window everywhere, and open programs where they belong', () => {
    let state = moveToSpace(two(['clock']), 1, EVERYWHERE);
    expect(windowsOn(stepSpace(state, 'one', 1), 'one').map(({ id }) => id)).toEqual([1]);
    state = assignApp(state, 'mail', 'space-2');
    state = open(state, ['mail']);
    expect(state).toMatchObject({ current: { one: 'space-2' }, focused: 2 });
    state = assignApp(state, 'clock', null);
    expect(state.windows[1]?.space).toBe('space-2');
  });

  it('take a window along by command', () => {
    const state = runCommand(two(['notes']), 'window-space-right');
    expect(state).toMatchObject({ current: { one: 'space-2' }, focused: 1 });
    expect(runCommand(state, 'window-space-right')).toBe(state);
  });
});

describe('full screen and split view', () => {
  it('is a space of its own beside the desktop, and goes back to the old place', () => {
    const start = snapWindow(two(['notes']), 1, 'left');
    const free = start.windows[1]?.free;
    const full = enterFull(start, 1);
    expect(ids(full)).toEqual(['space-1', 'space-3', 'space-2']);
    expect(full.current.one).toBe('space-3');
    expect(rectOf(full, 1)).toEqual(ONE.frame);
    const back = leaveFull(full, 1);
    expect(ids(back)).toEqual(['space-1', 'space-2']);
    expect(rectOf(back, 1)).toEqual(free);
    expect(back.current.one).toBe('space-1');
  });

  it('goes with its window, and other windows open on a desktop', () => {
    const full = enterFull(two(['notes']), 1);
    expect(open(full, ['mail'])).toMatchObject({ current: { one: 'space-1' } });
    const closed = closeWindow(full, 1);
    expect(ids(closed)).toEqual(['space-1', 'space-2']);
    expect(closed.current.one).toBe('space-1');
  });

  it('holds two windows with a divider that moves', () => {
    const start = two(['notes', 'mail']);
    let state = enterSplit(start, 1, 2);
    const space = state.current.one ?? '';
    expect(rectOf(state, 1)).toEqual({ x: 0, y: 0, width: 716, height: 900 });
    expect(rectOf(state, 2)).toEqual({ x: 724, y: 0, width: 716, height: 900 });
    expect(spaceTitle(state, space)).toBe('notes & mail');
    state = divide(state, space, 0.75);
    expect(rectOf(state, 1)?.width).toBe(1074);
    state = runCommand(state, 'swap-split');
    expect(rectOf(state, 2)?.x).toBe(0);
    // One leaves: the other one has the space for itself.
    const left = leaveFull(state, 1);
    expect(rectOf(left, 2)).toEqual(ONE.frame);
    expect(rectOf(left, 1)).toEqual(rectOf(start, 1));
    expect(left.current.one).toBe('space-1');
  });

  it('survives the desktop it came from', () => {
    let state = enterFull(two(['notes']), 1);
    state = removeSpace(state, 'space-1');
    expect(leaveFull(state, 1).windows[1]?.space).toBe('space-2');
  });
});

describe('screens', () => {
  it('that go give their desktops to the main one, and get them back', () => {
    let state = open(desk({}, [ONE, TWO]), ['notes']);
    state = moveToSpace(state, 1, state.current.two ?? '');
    const there = rectOf(state, 1);
    const one = setScreens(state, [ONE]);
    expect(one.spaces.map(({ row }) => row)).toEqual(['one', 'one']);
    expect(rectOf(one, 1)?.x).toBeLessThan(1440);
    const back = setScreens(one, [ONE, TWO]);
    expect(rectOf(back, 1)).toEqual(there);
    expect(back.windows[1]?.space).toBe(state.current.two);
    expect(back.current.one).toBe(state.current.one);
  });

  it('moves a window out from under a dock that comes to its side, and leaves the others', () => {
    const at = (x: number) => {
      const state = open(desk(), ['notes']);
      const [window] = Object.values(state.windows);
      if (!window) throw new Error('there is no window');
      const rect = { ...window.rect, x };
      return { ...state, windows: { [window.id]: { ...window, rect, free: rect } } };
    };
    const dock = (side: 'left' | 'right') => [
      { ...ONE, insets: { ...ONE.insets, bottom: 0, [side]: 78 } },
    ];
    expect(rectOf(setScreens(at(0), dock('left')), 1)?.x).toBe(78);
    expect(rectOf(setScreens(at(200), dock('left')), 1)?.x).toBe(200);
    expect(rectOf(setScreens(at(1040), dock('right')), 1)?.x).toBe(1440 - 78 - 400);
    // The person had it half out of the screen, so it stays there.
    expect(rectOf(setScreens(at(-150), dock('left')), 1)?.x).toBe(-150);
  });

  it('arrange their windows again when the dock or the size changes', () => {
    let state = open(desk(), ['notes', 'mail']);
    state = enterFull(snapWindow(state, 1, 'left'), 2);
    const small = { ...ONE, frame: { ...ONE.frame, width: 1000, height: 700 } };
    const next = setScreens(state, [{ ...small, insets: { ...ONE.insets, bottom: 0 } }]);
    expect(rectOf(next, 1)).toEqual({ x: 0, y: 30, width: 500, height: 670 });
    expect(rectOf(next, 2)).toEqual(small.frame);
  });

  it('keep a free window reachable on a smaller one', () => {
    const state = openWindow(desk(), {
      id: 1,
      app: 'notes',
      rect: { x: 1000, y: 500, width: 400, height: 300 },
    });
    const small = { ...ONE, frame: { ...ONE.frame, width: 800, height: 600 } };
    const rect = rectOf(setScreens(state, [small]), 1);
    expect(rect && rect.x + rect.width).toBeLessThanOrEqual(800);
    expect(rect && rect.y + rect.height).toBeLessThanOrEqual(530);
  });

  it('change desktops together or each by itself', () => {
    let state = open(desk({}, [ONE, TWO]), ['notes', 'mail']);
    state = moveToSpace(state, 2, state.current.two ?? '');
    const shared = setSeparate(state, false);
    expect(Object.keys(shared.current)).toEqual(['shared']);
    const apart = setSeparate(shared, true);
    expect(windowsOn(apart, 'one')).toHaveLength(1);
    expect(Object.keys(apart.current).sort()).toEqual(['one', 'two']);
  });

  it('are divided among tiles each by itself in the shared row', () => {
    let state = desk({ separate: false }, [ONE, TWO]);
    state = setTiled(state, state.current.shared ?? '', true);
    state = openWindow(state, {
      id: 1,
      app: 'a',
      rect: { x: 100, y: 100, width: 300, height: 200 },
    });
    state = openWindow(state, {
      id: 2,
      app: 'b',
      rect: { x: 1600, y: 100, width: 300, height: 200 },
    });
    expect(rectOf(state, 1)).toEqual({ x: 0, y: 30, width: 1440, height: 800 });
    expect(rectOf(state, 2)).toEqual({ x: 1440, y: 30, width: 1000, height: 770 });
  });
});

describe('the next session', () => {
  it('has the desktops, and each window gets its place when its program opens it', () => {
    let state = two(['notes', 'mail', 'web']);
    state = snapWindow(moveToSpace(state, 2, 'space-2'), 2, 'right');
    state = enterFull(renameSpace(state, 'space-2', 'Post'), 3);
    const next = loadDesktop(saveDesktop(state), [ONE]);
    expect(savedApps(next)).toEqual(['notes', 'mail', 'web']);
    let opened = openWindow(next, { id: 20, app: 'mail', title: 'mail 2' });
    expect(opened.windows[20]).toMatchObject({ space: 'space-2', zone: 'right' });
    expect(rectOf(opened, 20)).toEqual({ x: 720, y: 30, width: 720, height: 800 });
    opened = openWindow(opened, { id: 21, app: 'web', title: 'web 3' });
    expect(opened.spaces.find(({ id }) => id === opened.windows[21]?.space)?.kind).toBe('full');
    expect(spaceTitle(opened, 'space-2')).toBe('Post');
    expect(savedApps(opened)).toEqual(['notes']);
  });

  it('lets go of the old margins, but keeps a gap that somebody chose', () => {
    const saved = (version: number, gap: number): string =>
      saveDesktop(two(['notes']))
        .replace(/"version":\d+/, `"version":${version}`)
        .replace(/"gap":\d+/, `"gap":${gap}`);
    expect(loadDesktop(saved(1, 8), [ONE]).settings.gap).toBe(0);
    expect(loadDesktop(saved(1, 12), [ONE]).settings.gap).toBe(12);
    expect(loadDesktop(saved(2, 8), [ONE]).settings.gap).toBe(8);
  });

  it.each(['', '{', '[]', '{"version":9}', '{"version":1,"spaces":[{"id":"x"}],"windows":[1]}'])(
    'begins anew with %s',
    (json) => {
      const { spaces, current } = loadDesktop(json, [ONE]);
      expect(spaces).toHaveLength(1);
      expect(current.one).toBe(spaces[0]?.id);
      expect(createDesktop([ONE]).spaces).toHaveLength(1);
    },
  );
});
