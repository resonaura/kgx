// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Launchpad,
  launchpadGrid,
  type LaunchpadPages,
  type LaunchpadProps,
} from '../src/index.js';
import { cellAt, cellCorner, pageAfter } from '../src/launchpad/grid.js';
import { screen, type Screen } from './fixtures/screen.js';

const SIZE = { width: 1200, height: 800 };
const SHAPE = { columns: 3, rows: 2 };
const APPS = ['Mail', 'Maps', 'Music', 'Notes', 'Photos', 'Terminal', 'Calendar', 'Clock'].map(
  (name) => ({ id: name.toLowerCase(), name }),
);
const PAGES: LaunchpadPages = [
  ['mail', 'maps', { kind: 'folder', id: 'f', name: 'Media', apps: ['music', 'photos'] }, 'notes'],
];

let shown: Screen | undefined;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  shown?.close();
  vi.useRealTimers();
});

function open(over: Partial<LaunchpadProps> = {}) {
  const log = { launch: vi.fn(), close: vi.fn(), pages: vi.fn() };
  function Owner() {
    const [pages, setPages] = React.useState(PAGES);
    return (
      <Launchpad
        open
        {...SIZE}
        {...SHAPE}
        apps={APPS}
        pages={pages}
        onPagesChange={(next) => {
          log.pages(next);
          setPages(next);
        }}
        onLaunch={log.launch}
        onClose={log.close}
        {...over}
      />
    );
  }
  shown = screen(<Owner />);
  const view = shown;
  const search = view.named('Search');
  const root = view.named('Launchpad', 'dialog');
  const chosen = () =>
    view
      .all('[role="option"][aria-selected="true"]')
      .map((el) => el.ariaLabel ?? el.getAttribute('aria-label'));
  const order = () =>
    view
      .all('[role="group"]:not([inert]) [role="option"]')
      .map((el) => el.getAttribute('aria-label'));
  const grid = launchpadGrid(SIZE.width, SIZE.height, SHAPE);
  const centre = (index: number, aside = 0): readonly [number, number] => {
    const { x, y } = cellCorner(grid, index);
    return [x + grid.cellWidth / 2 + aside, y + (grid.cellHeight - 24) / 2];
  };
  return { ...log, view, search, root, chosen, order, centre };
}

describe('the grid of a Launchpad', () => {
  it('fits the screen and finds the cell under the pointer', () => {
    const grid = launchpadGrid(SIZE.width, SIZE.height, SHAPE);
    const { x, y } = cellCorner(grid, 4);
    expect(cellAt(grid, x + grid.cellWidth / 2, y + grid.cellHeight / 2 - 12)).toEqual({
      index: 4,
      onto: true,
    });
    expect(cellAt(grid, x + 4, y + 4)).toEqual({ index: 4, onto: false });
    expect(cellAt(grid, 2, 2)).toBeNull();
    expect(launchpadGrid(320, 480).columns).toBe(3);
  });

  it('turns a page after a third of the way or a throw, never past the last', () => {
    expect(pageAfter(0, 3, -300, 1000, 0)).toBe(0);
    expect(pageAfter(0, 3, -400, 1000, 0)).toBe(1);
    expect(pageAfter(0, 3, -50, 1000, -900)).toBe(1);
    expect(pageAfter(2, 3, -900, 1000, -900)).toBe(2);
    expect(pageAfter(0, 3, 900, 1000, 900)).toBe(0);
  });
});

describe('Launchpad', () => {
  it('shows the saved order, then what is new, on pages', () => {
    const { order, view, search } = open();
    expect(order()).toEqual(['Mail', 'Maps', 'Media, folder', 'Notes', 'Terminal', 'Calendar']);
    view.click(view.named('Page 2 of 2', 'button'));
    expect(order()).toEqual(['Clock']);
    view.key(search, 'PageUp');
    expect(order()[0]).toBe('Mail');
  });

  it('finds programs, those in folders too, and opens the first with Enter', () => {
    const { view, search, launch, close, order, chosen } = open();
    if (!(search instanceof HTMLInputElement)) throw new Error('no field');
    const type = (value: string): void =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
          search,
          value,
        );
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
    type('mu');
    expect(order()).toEqual(['Music']);
    expect(chosen()).toEqual(['Music']);
    view.key(search, 'Enter');
    expect(launch).toHaveBeenCalledWith('music');
    type('zzz');
    expect(view.root.textContent).toContain('No Results');
    view.key(search, 'Escape');
    expect(close).not.toHaveBeenCalled();
    expect(order()).toHaveLength(6);
    view.key(search, 'Escape');
    expect(close).toHaveBeenCalledOnce();
  });

  it('walks with the arrows, on to the next page, and moves with Alt', () => {
    const { view, search, chosen, order, pages } = open();
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight']) view.key(search, key);
    expect(chosen()).toEqual(['Media, folder']);
    view.key(search, 'ArrowRight');
    expect(order()).toEqual(['Clock']);
    expect(chosen()).toEqual(['Clock']);
    view.key(search, 'PageUp');
    view.key(search, 'ArrowRight');
    view.key(search, 'ArrowRight', { altKey: true });
    expect(pages).toHaveBeenCalledOnce();
    expect(order().slice(0, 2)).toEqual(['Maps', 'Mail']);
    expect(chosen()).toEqual(['Mail']);
  });

  it('opens a folder, renames it and takes a program out with the keyboard', () => {
    const { view, search, launch, order } = open();
    view.click(view.named('Media, folder', 'option'));
    expect(view.named('Media', 'dialog')).toBeTruthy();
    view.key(search, 'ArrowRight');
    view.key(search, 'ArrowRight');
    view.key(search, 'Enter');
    expect(launch).toHaveBeenCalledWith('photos');
    view.key(search, 'ArrowUp', { altKey: true });
    expect(order()).toEqual(['Mail', 'Maps', 'Music', 'Photos', 'Notes', 'Terminal']);
  });

  it('carries an icon between two others', () => {
    const { view, root, order, centre, launch, pages } = open();
    const mail = view.named('Mail', 'option');
    view.pointer(mail, 'pointerdown', ...centre(0), { button: 0, buttons: 1 });
    view.pointer(mail, 'pointermove', ...centre(3, 90), { buttons: 1 });
    expect(view.all('[data-kgx-kind="launchpad-held"]')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(200));
    expect(order()).toEqual(['Maps', 'Media, folder', 'Notes', 'Mail', 'Terminal', 'Calendar']);
    expect(pages).not.toHaveBeenCalled();
    view.pointer(root, 'pointerup', ...centre(3, 90));
    view.click(mail);
    expect(launch).not.toHaveBeenCalled();
    expect(pages).toHaveBeenCalledOnce();
    expect(order()[3]).toBe('Mail');
  });

  it('makes a folder of two programs and turns the page at the side', () => {
    const { view, root, order, centre } = open();
    const mail = view.named('Mail', 'option');
    view.pointer(mail, 'pointerdown', ...centre(0), { button: 0, buttons: 1 });
    view.pointer(mail, 'pointermove', ...centre(1), { buttons: 1 });
    view.pointer(root, 'pointerup', ...centre(1));
    expect(order().slice(0, 2)).toEqual(['Folder, folder', 'Media, folder']);
    const notes = view.named('Notes', 'option');
    view.pointer(notes, 'pointerdown', ...centre(2), { button: 0, buttons: 1 });
    view.pointer(notes, 'pointermove', SIZE.width - 10, 300, { buttons: 1 });
    act(() => vi.advanceTimersByTime(600));
    view.pointer(root, 'pointerup', SIZE.width - 10, 300);
    expect(order()).toEqual(['Clock', 'Notes']);
  });

  it('puts the icons in order after one was held, and asks to remove those that may go', () => {
    const onRemove = vi.fn();
    const { view, root, launch, close, centre, search } = open({
      onRemove,
      apps: APPS.map((app) => ({ ...app, removable: app.id === 'maps' })),
    });
    const signs = () => view.all('[data-kgx-kind="launchpad-remove"]');
    const maps = view.named('Maps', 'option');
    view.pointer(maps, 'pointerdown', ...centre(1), { button: 0, buttons: 1 });
    expect(signs()).toHaveLength(0);
    act(() => vi.advanceTimersByTime(650));
    view.pointer(root, 'pointerup', ...centre(1));
    view.click(maps);
    expect(launch).not.toHaveBeenCalled();
    expect(signs()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(100));
    // Among icons that shake a press starts nothing.
    view.click(view.named('Mail', 'option'));
    expect(launch).not.toHaveBeenCalled();
    view.click(view.named('Remove Maps', 'button'));
    expect(onRemove).toHaveBeenCalledWith('maps');
    view.click(root);
    expect(signs()).toHaveLength(0);
    expect(close).not.toHaveBeenCalled();
    view.key(search, 'ArrowRight');
    view.key(search, 'Delete');
    expect(onRemove).toHaveBeenCalledOnce();
    view.key(search, 'ArrowRight');
    view.key(search, 'Delete');
    expect(onRemove).toHaveBeenCalledTimes(2);
  });

  it('swipes to another page and leaves on a press beside the icons', () => {
    const { view, root, order, close } = open();
    view.pointer(root, 'pointerdown', 900, 20, { button: 0, buttons: 1 });
    view.pointer(root, 'pointermove', 300, 20, { buttons: 1 });
    view.pointer(root, 'pointerup', 300, 20);
    view.click(root);
    expect(order()).toEqual(['Clock']);
    expect(close).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(100));
    view.click(root);
    expect(close).toHaveBeenCalledOnce();
  });

  it('names a folder for what is in it and shows the menu of a program', () => {
    const folderName = vi.fn(() => 'Post');
    const pick = vi.fn();
    const { view, root, order, centre } = open({
      folderName,
      menuOf: () => [{ label: 'Keep', onSelect: pick }],
    });
    const mail = view.named('Mail', 'option');
    view.menu(mail);
    view.click(view.named('Keep', 'menuitem'));
    expect(pick).toHaveBeenCalledOnce();
    view.pointer(mail, 'pointerdown', ...centre(0), { button: 0, buttons: 1 });
    view.pointer(mail, 'pointermove', ...centre(1), { buttons: 1 });
    view.pointer(root, 'pointerup', ...centre(1));
    expect(folderName).toHaveBeenCalledWith(['maps', 'mail']);
    expect(order()[0]).toBe('Post, folder');
  });

  it('goes only when it has faded', () => {
    shown = screen(<div />);
    const at = (isOpen: boolean) => (
      <Launchpad
        open={isOpen}
        {...SIZE}
        apps={APPS}
        pages={[]}
        onPagesChange={vi.fn()}
        onLaunch={vi.fn()}
        onClose={vi.fn()}
      />
    );
    shown.render(at(true));
    shown.render(at(false));
    expect(shown.all('[role="dialog"]')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(250));
    expect(shown.all('[role="dialog"]')).toHaveLength(0);
  });

  it('pans pages on 2-finger wheel and 3-finger swipe and forwards pinch zoom', () => {
    const onZoom = vi.fn(() => true);
    let swipeHandler: { pan: (dx: number) => void; finish: (cancelled: boolean) => void } | null =
      null;
    const { root, order } = open({
      onZoom,
      bindSwipe: (handler) => {
        swipeHandler = handler;
        return () => {
          swipeHandler = null;
        };
      },
    });
    expect(order()[0]).toBe('Mail');
    // Trackpad 2-finger swipe left turns to page 2.
    act(() => {
      root.dispatchEvent(new WheelEvent('wheel', { deltaX: 360, deltaY: 0, bubbles: true }));
      vi.advanceTimersByTime(150);
    });
    expect(order()).toEqual(['Clock']);
    // 3/4-finger swipe right returns to page 1.
    act(() => {
      swipeHandler?.pan(400);
      swipeHandler?.finish(false);
    });
    expect(order()[0]).toBe('Mail');
    // Pinch-to-zoom wheel is forwarded instead of being swallowed.
    act(() => {
      const pinchWheel = Object.assign(
        new WheelEvent('wheel', { deltaX: 0, deltaY: -40, bubbles: true, cancelable: true }),
        { ctrlKey: true },
      );
      root.dispatchEvent(pinchWheel);
    });
    expect(onZoom).toHaveBeenCalledWith(-40);
  });
});
