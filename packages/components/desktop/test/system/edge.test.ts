/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { readWishes, WISHES } from '../../src/core/wishes.js';
import { trashTileRect } from '../../src/programs/trash/overlap.js';
import { dockHome, withInsets } from '../../src/system/edge.js';

const SCREEN = { id: 'one', frame: { x: 0, y: 0, width: 1440, height: 900 }, scale: 2 };
const OTHER = { ...SCREEN, id: 'two' };
const SLOTS = [
  { id: 'files', width: 48 },
  { id: 'trash', width: 48 },
];

it('leaves room for the dock at the side it is at, and only on its screen', () => {
  for (const side of ['left', 'right', 'bottom'] as const) {
    const [main, other] = withInsets([SCREEN, OTHER], { ...WISHES.dock, side, tile: 48 });
    const { top, ...sides } = main?.insets ?? { top: 0 };
    expect(top).toBeGreaterThan(0);
    expect(sides).toEqual({ left: 0, right: 0, bottom: 0, [side]: 78 });
    expect(other?.insets).toMatchObject({ left: 0, right: 0, bottom: 0 });
  }
  const [hidden] = withInsets([SCREEN], { ...WISHES.dock, side: 'left', autoHide: true });
  expect(hidden?.insets.left).toBe(0);
});

it('knows where the trash is at each side', () => {
  const at = (side: 'left' | 'right' | 'bottom') => trashTileRect(SCREEN.frame, 48, SLOTS, 6, side);
  expect(at('bottom')).toEqual({ x: 722, y: 834, width: 48, height: 48 });
  expect(at('right')).toEqual({ x: 1374, y: 452, width: 48, height: 48 });
  expect(at('left')).toEqual({ x: 18, y: 452, width: 48, height: 48 });
});

it('reads the side with care', () => {
  expect(readWishes({ dock: { side: 'right' } }).dock.side).toBe('right');
  expect(readWishes({ dock: { side: 'top' } }).dock.side).toBe('bottom');
  expect(readWishes({ dock: {} }).dock.side).toBe('bottom');
});

it('stands on the screen it was called to, and at a side on the outermost one', () => {
  const at = (id: string, x: number) => ({ ...SCREEN, id, frame: { ...SCREEN.frame, x } });
  const screens = [at('main', 0), at('west', -1440), at('east', 1440)];
  const home = (side: 'left' | 'right' | 'bottom', called: string | null = null) =>
    dockHome(screens, side, called)?.id;
  expect(home('bottom')).toBe('main');
  expect(home('bottom', 'east')).toBe('east');
  expect(home('bottom', 'gone')).toBe('main');
  expect(home('left')).toBe('west');
  expect(home('right', 'west')).toBe('east');
  const taken = withInsets(screens, { ...WISHES.dock, side: 'bottom', autoHide: false }, 'east');
  expect(taken.map(({ insets }) => insets.bottom > 0)).toEqual([false, false, true]);
});
