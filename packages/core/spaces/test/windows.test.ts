/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  activateApp,
  arrangeWindows,
  closeWindow,
  cycleWindow,
  dragWindow,
  dropWindow,
  endApp,
  focusWindow,
  hideApp,
  keepAbove,
  layInRow,
  minimizeWindow,
  openWindow,
  resizeWindow,
  runCommand,
  setTiled,
  snapWindow,
  unsnapWindow,
  zoomWindow,
} from '../src/index.js';
import { desk, ONE, open, rectOf, TWO } from './desk.js';

const LEFT = { x: 0, y: 30, width: 720, height: 800 };
const RIGHT = { x: 720, y: 30, width: 720, height: 800 };

describe('windows and programs', () => {
  it('opens in the middle, then a step further, and gives the keyboard to the last', () => {
    const state = open(desk(), ['notes', 'mail']);
    expect(rectOf(state, 1)).toEqual({ x: 520, y: 197, width: 400, height: 300 });
    expect(rectOf(state, 2)).toEqual({ x: 546, y: 223, width: 400, height: 300 });
    expect(state).toMatchObject({ focused: 2, apps: ['mail', 'notes'], order: [1, 2] });
  });

  it('keeps a program in front that has closed its last window', () => {
    const state = closeWindow(open(desk(), ['notes', 'mail']), 2);
    expect(state).toMatchObject({ focused: null, apps: ['mail', 'notes'] });
    expect(endApp(state, 'mail')).toMatchObject({ focused: 1, apps: ['notes'] });
  });

  it('goes to the next window of the same program', () => {
    const state = open(desk(), ['notes', 'mail', 'notes']);
    expect(closeWindow(state, 3).focused).toBe(1);
    expect(minimizeWindow(state, 3)).toMatchObject({
      focused: 1,
      windows: { 3: { minimized: true } },
    });
  });

  it('brings all windows of a program to the front, but one by a press on it', () => {
    const state = open(desk(), ['notes', 'notes', 'mail']);
    expect(activateApp(state, 'notes')).toMatchObject({ order: [3, 1, 2], focused: 2 });
    expect(focusWindow(state, 1)).toMatchObject({ order: [2, 3, 1], focused: 1 });
  });

  it('keeps a window in front until it is let go, and gives the keyboard to others below it', () => {
    let state = keepAbove(open(desk(), ['notes', 'mail', 'mail']), 1, true);
    expect(state.order).toEqual([2, 3, 1]);
    state = focusWindow(state, 2);
    expect(state).toMatchObject({ order: [3, 2, 1], focused: 2, apps: ['mail', 'notes'] });
    expect(open(state, ['files'])).toMatchObject({ order: [3, 2, 4, 1], focused: 4 });
    expect(activateApp(state, 'mail').order.at(-1)).toBe(1);
    expect(focusWindow(keepAbove(state, 1, false), 3).order).toEqual([2, 1, 3]);
  });

  it('lays windows down, then to the right, each at its own size', () => {
    const state = open(desk(), ['a', 'a', 'a', 'b']);
    const laid = layInRow(state, [3, 1, 2]);
    expect([3, 1, 2].map((id) => rectOf(laid, id))).toEqual([
      { x: 12, y: 42, width: 400, height: 300 },
      { x: 12, y: 354, width: 400, height: 300 },
      { x: 424, y: 42, width: 400, height: 300 },
    ]);
    expect(rectOf(laid, 4)).toEqual(rectOf(state, 4));
    expect(layInRow(state, [])).toBe(state);
  });

  it('restores a minimised window from the dock, not from the switcher', () => {
    const state = minimizeWindow(open(desk(), ['notes', 'mail']), 1);
    expect(activateApp(state, 'notes').focused).toBeNull();
    expect(activateApp(state, 'notes', { restore: true })).toMatchObject({
      focused: 1,
      windows: { 1: { minimized: false } },
    });
  });

  it('hides a program and goes to the one before', () => {
    const state = hideApp(open(desk(), ['notes', 'mail']), 'mail');
    expect(state).toMatchObject({ focused: 1, hidden: ['mail'], apps: ['notes', 'mail'] });
    expect(activateApp(state, 'mail')).toMatchObject({ focused: 2, hidden: [] });
  });

  it('gives each window of a program its turn, there and back', () => {
    const state = open(desk(), ['notes', 'notes', 'notes', 'mail']);
    const front = activateApp(state, 'notes');
    const seen = [front, cycleWindow(front, 1)];
    seen.push(cycleWindow(seen[1] ?? front, 1), cycleWindow(cycleWindow(front, 1), -1));
    expect(seen.map(({ focused }) => focused)).toEqual([3, 1, 2, 3]);
  });

  it('keeps a dialog over its window', () => {
    let state = open(desk(), ['notes', 'mail']);
    state = openWindow(state, { id: 9, app: 'notes', parent: 1, width: 200, height: 100 });
    state = focusWindow(state, 2);
    expect(focusWindow(state, 1)).toMatchObject({ order: [2, 1, 9], focused: 9 });
  });
});

describe('snapping', () => {
  it('fills a half and goes back to the place before', () => {
    const start = open(desk(), ['notes']);
    const own = rectOf(start, 1);
    let state = snapWindow(start, 1, 'left');
    expect(rectOf(state, 1)).toEqual(LEFT);
    state = snapWindow(state, 1, 'top-right');
    expect(rectOf(state, 1)).toEqual({ ...RIGHT, height: 400 });
    expect(rectOf(unsnapWindow(state, 1), 1)).toEqual(own);
    expect(rectOf(zoomWindow(zoomWindow(state, 1), 1), 1)).toEqual(own);
  });

  it('shows where a dragged window goes, and gives it its size back when it is taken away', () => {
    const start = open(desk(), ['notes']);
    const drag = dragWindow(start, 1, { x: 600, y: 210 }, { x: 0, y: 400 });
    expect(drag.preview).toEqual(LEFT);
    const snapped = dropWindow(start, drag, 1, { x: 0, y: 400 });
    expect(snapped.windows[1]).toMatchObject({ zone: 'left', rect: LEFT });

    const away = dragWindow(snapped, 1, { x: 360, y: 40 }, { x: 700, y: 300 });
    expect(away.preview).toBeNull();
    // The pointer was in the middle of the title, and stays there.
    expect(rectOf(away.state, 1)).toEqual({ x: 500, y: 290, width: 400, height: 300 });
    expect(dropWindow(snapped, away, 1, { x: 700, y: 300 }).windows[1]?.zone).toBeNull();
  });

  it('does not snap a window of one size', () => {
    const fixed = { minWidth: 300, minHeight: 200, maxWidth: 300, maxHeight: 200 };
    const state = open(desk(), ['about'], { limits: fixed });
    expect(state.windows[1]).toMatchObject({ resizable: false, floating: true });
    expect(snapWindow(state, 1, 'left')).toBe(state);
    expect(dragWindow(state, 1, { x: 600, y: 210 }, { x: 0, y: 400 }).preview).toBeNull();
    expect(snapWindow(state, 1, 'center').windows[1]?.rect).toMatchObject({ x: 570, y: 330 });
  });

  it('respects the sizes of a program in a half of the screen', () => {
    const state = open(desk(), ['wide'], { limits: { minWidth: 800, minHeight: 100 } });
    const snapped = snapWindow(state, 1, 'right');
    expect(rectOf(snapped, 1)).toEqual({ x: 640, y: 30, width: 800, height: 800 });
  });

  it('arranges the window in front with those behind it', () => {
    const state = arrangeWindows(open(desk(), ['a', 'b', 'c', 'd']), 4, 'left-quarters');
    expect(rectOf(state, 4)).toEqual(LEFT);
    expect(rectOf(state, 3)).toEqual({ ...RIGHT, height: 400 });
    expect(rectOf(state, 2)).toEqual({ ...RIGHT, y: 430, height: 400 });
    expect(state.windows[1]?.zone).toBeNull();
  });

  it('moves the common side of two arranged windows, again and again', () => {
    let state = arrangeWindows(open(desk(), ['a', 'b']), 2, 'left-right');
    state = resizeWindow(state, 2, 'e', 100, 0);
    state = resizeWindow(state, 1, 'w', -50, 0);
    expect(rectOf(state, 2)).toEqual({ ...LEFT, width: 770 });
    expect(rectOf(state, 1)).toEqual({ ...RIGHT, x: 770, width: 670 });
    expect(rectOf(unsnapWindow(state, 2), 2)).toMatchObject({ width: 400, height: 300 });
  });

  it('carries a window over to another screen and arranges it there', () => {
    const start = open(desk({}, [ONE, TWO]), ['notes']);
    const at = { x: 2439, y: 300 };
    const drag = dragWindow(start, 1, { x: 600, y: 210 }, at);
    const state = dropWindow(start, drag, 1, at);
    expect(rectOf(state, 1)).toEqual({ x: 1940, y: 30, width: 500, height: 770 });
    expect(state.windows[1]?.space).toBe(state.current.two);
    expect(state.screen).toBe('two');
  });
});

describe('what a drag may do', () => {
  const from = { x: 600, y: 210 };
  const [side, menuBar, middle] = [
    { x: 0, y: 400 },
    { x: 700, y: 0 },
    { x: 1300, y: 400 },
  ];
  const drop = (settings: Parameters<typeof desk>[0], to: typeof from, anywhere = false) =>
    dragWindow(open(desk(settings), ['notes']), 1, from, to, { anywhere }).drop;

  it('has a switch for the sides, one for the menu bar and one for the key', () => {
    expect(drop({}, menuBar)).toMatchObject({ zone: 'fill' });
    expect(drop({ bar: false }, menuBar)).toBeNull();
    expect(drop({ bar: false }, side)).toMatchObject({ zone: 'left' });
    expect(drop({ edges: false }, side)).toBeNull();
    expect(drop({ edges: false }, menuBar)).toMatchObject({ zone: 'fill' });
    expect(drop({ edges: false, bar: false }, middle, true)).toMatchObject({ type: 'zone' });
    expect(drop({ held: false }, middle, true)).toBeNull();
  });
});

describe('tiling', () => {
  const tiled = () => {
    const state = desk();
    return open(setTiled(state, state.current.one ?? '', true), ['a', 'b', 'c']);
  };

  it('halves the slot of the window with the keyboard', () => {
    const state = tiled();
    expect(rectOf(state, 1)).toEqual(LEFT);
    expect(rectOf(state, 2)).toEqual({ ...RIGHT, height: 400 });
    expect(rectOf(state, 3)).toEqual({ ...RIGHT, y: 430, height: 400 });
  });

  it('gives the room of a closed window to its neighbour', () => {
    expect(rectOf(closeWindow(tiled(), 2), 3)).toEqual(RIGHT);
    const down = minimizeWindow(tiled(), 1);
    expect(rectOf(down, 2)).toMatchObject({ x: 0, width: 1440 });
    expect(rectOf(focusWindow(down, 1), 1)).not.toEqual(rectOf(down, 1));
  });

  it('resizes all windows along a split, not below what they need', () => {
    const state = resizeWindow(tiled(), 2, 'w', -200, 0);
    expect(rectOf(state, 1)).toMatchObject({ width: 520 });
    expect(rectOf(state, 3)).toMatchObject({ x: 520, width: 920 });
    expect(rectOf(resizeWindow(state, 2, 'w', -900, 0), 1)).toMatchObject({ width: 240 });
    // The side of the screen does not move.
    expect(resizeWindow(state, 1, 'w', 50, 0).windows).toEqual(state.windows);
  });

  it('swaps windows in the middle of each other and splits at a side', () => {
    const start = tiled();
    const drop = (x: number, y: number) =>
      dropWindow(start, dragWindow(start, 1, { x: 300, y: 40 }, { x, y }), 1, { x, y });
    expect(rectOf(drop(1080, 230), 1)).toEqual(rectOf(start, 2));
    expect(rectOf(drop(1080, 230), 2)).toEqual(LEFT);
    const beside = drop(1080, 800);
    expect(rectOf(beside, 1)).toEqual({ x: 0, y: 630, width: 1440, height: 200 });
    // Let go of over nothing it goes back to its slot.
    expect(rectOf(drop(300, 895), 1)).toEqual(LEFT);
  });

  it('has a way back to the own places of the windows', () => {
    const before = open(desk(), ['a', 'b']);
    const space = before.current.one ?? '';
    const state = setTiled(setTiled(before, space, true), space, false);
    expect([1, 2].map((id) => rectOf(state, id))).toEqual([1, 2].map((id) => rectOf(before, id)));
  });

  it('leaves dialogs and floating windows alone', () => {
    let state = openWindow(tiled(), { id: 9, app: 'a', dialog: true, width: 200, height: 100 });
    expect(rectOf(state, 9)).toMatchObject({ width: 200, height: 100 });
    state = runCommand(focusWindow(state, 2), 'float');
    expect(rectOf(state, 2)).toMatchObject({ width: 400, height: 300 });
    expect(rectOf(state, 3)).toEqual(RIGHT);
    expect(rectOf(runCommand(state, 'float'), 2)).not.toMatchObject({ width: 400 });
  });

  it('is moved about with the keyboard', () => {
    const state = focusWindow(tiled(), 1);
    expect(runCommand(state, 'focus:right').focused).toBe(2);
    expect(rectOf(runCommand(state, 'move:right'), 1)).toEqual(rectOf(state, 2));
    expect(rectOf(runCommand(state, 'resize:right'), 1)).toMatchObject({ width: 760 });
    expect(rectOf(runCommand(focusWindow(state, 2), 'resize:right'), 2)).toMatchObject({
      width: 760,
    });
  });

  it('shares a slot that is too small for what the windows need', () => {
    const state = desk();
    const tight = open(setTiled(state, state.current.one ?? '', true), ['a', 'b'], {
      limits: { minWidth: 900, minHeight: 100 },
    });
    // Both keep their least size and stay on the screen.
    expect(rectOf(tight, 1)).toMatchObject({ x: 0, width: 900 });
    expect(rectOf(tight, 2)).toMatchObject({ x: 540, width: 900 });
  });
});

it('previews the exact constrained frame and offers top and bottom halves with the modifier', () => {
  const state = open(desk(), ['wide'], {
    limits: { minWidth: 940, minHeight: 200, maxHeight: 550 },
  });
  const from = { x: 620, y: 280 };
  for (const [x, y, zone] of [
    [1, 400, 'left'],
    [700, 90, 'top'],
    [700, 800, 'bottom'],
  ] as const) {
    const to = { x, y };
    const drag = dragWindow(state, 1, from, to, { anywhere: true });
    expect(drag.drop).toEqual({ type: 'zone', zone });
    expect(drag.preview).toEqual(rectOf(dropWindow(state, drag, 1, to), 1));
  }
});
