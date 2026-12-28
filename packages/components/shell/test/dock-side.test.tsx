// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dock, type DockItem } from '../src/index.js';
import { boxAt, turned } from '../src/dock/geometry.js';
import { DockMotion } from '../src/dock/motion.js';
import { screen, type Screen } from './fixtures/screen.js';

const ITEMS: readonly DockItem[] = [
  { id: 'files', label: 'Files', running: true },
  { id: 'mail', label: 'Mail', movable: true },
  { id: 'maps', label: 'Maps', movable: true },
];
const middle = (index: number) => 10 + index * 52 + 24;

describe('the geometry of a dock at a side', () => {
  it('has the outer edge at the edge of the screen', () => {
    // 12 of 72 are left between a tile and the edge.
    expect(boxAt('bottom', 72, 10, 12, 48, 48)).toEqual({
      left: 10,
      top: 12,
      width: 48,
      height: 48,
    });
    expect(boxAt('right', 72, 10, 4, 30, 20)).toEqual({ left: 4, top: 10, width: 20, height: 30 });
    expect(boxAt('left', 72, 10, 4, 30, 20)).toEqual({ left: 48, top: 10, width: 20, height: 30 });
  });

  it('grows into the screen from each side', () => {
    expect(turned('bottom', 3, -5)).toEqual({ x: 3, y: -5 });
    expect(turned('right', 3, -5)).toEqual({ x: -5, y: 3 });
    expect(turned('left', 3, -5)).toEqual({ x: 5, y: 3 });
  });

  it('moves tiles and tray along the side', () => {
    const motion = new DockMotion(
      () => true,
      () => undefined,
    );
    const [tile, tray] = [vi.fn(), vi.fn()];
    motion.layer('a')({ set: tile });
    motion.layer('tray')({ set: tray });
    const slots = [{ id: 'a', width: 48 }];
    motion.update({ side: 'left', slots, tile: 48, gap: 4, paddingX: 10, max: 2, drawn: 2 });
    motion.point(24);
    expect(tile.mock.lastCall?.[0]).toMatchObject({ x: 24, scale: 1 });
    expect(tray.mock.lastCall?.[0]).toEqual({ y: expect.any(Number), height: 116 });
    motion.dispose();
  });
});

describe.each(['left', 'right'] as const)('a dock at the %s', (side) => {
  let shown: Screen | undefined;
  afterEach(() => shown?.close());
  const away = side === 'left' ? 1 : -1;

  it('stands upright and walks with the arrows up and down', () => {
    shown = screen(<Dock side={side} items={ITEMS} onActivate={vi.fn()} />);
    const bar = shown.named('Dock', 'toolbar');
    expect([bar.style.width, bar.style.height]).toEqual(['72px', '172px']);
    const files = shown.named('Files, running');
    files.focus();
    shown.key(files, 'ArrowDown');
    expect(document.activeElement?.getAttribute('data-dock-id')).toBe('mail');
    shown.key(shown.named('Mail'), 'ArrowUp');
    expect(document.activeElement?.getAttribute('data-dock-id')).toBe('files');
    shown.key(files, 'ArrowRight');
    shown.key(files, 'ArrowLeft');
    expect(document.activeElement?.getAttribute('data-dock-id')).toBe('files');
  });

  it('opens a menu with the arrow into the screen', () => {
    const menu = vi.fn(() => [{ label: 'Open' }]);
    shown = screen(<Dock side={side} items={ITEMS} onActivate={vi.fn()} menu={menu} />);
    const mail = shown.named('Mail');
    shown.key(mail, side === 'left' ? 'ArrowLeft' : 'ArrowRight');
    expect(menu).not.toHaveBeenCalled();
    shown.key(mail, side === 'left' ? 'ArrowRight' : 'ArrowLeft');
    expect(menu).toHaveBeenCalledWith('mail');
  });

  it('carries a tile along the side, and out of it into the screen', () => {
    const [reorder, remove] = [vi.fn(), vi.fn()];
    shown = screen(
      <Dock side={side} items={ITEMS} onActivate={vi.fn()} onReorder={reorder} onRemove={remove} />,
    );
    const mail = shown.named('Mail');
    shown.pointer(mail, 'pointerdown', 40, middle(1), { button: 0 });
    shown.pointer(mail, 'pointermove', 40, middle(2));
    shown.pointer(mail, 'pointerup', 40, middle(2));
    expect(reorder).toHaveBeenCalledWith(['files', 'maps', 'mail']);
    expect(remove).not.toHaveBeenCalled();
    shown.pointer(mail, 'pointerdown', 40, middle(1), { button: 0 });
    shown.pointer(mail, 'pointermove', 40 + away * 100, middle(1));
    shown.pointer(mail, 'pointerup', 40 + away * 100, middle(1));
    expect(remove).toHaveBeenCalledWith('mail');
  });
});
