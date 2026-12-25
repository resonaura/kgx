/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it, vi } from 'vitest';
import { DropTiles } from '../src/core/tiles.js';

it('marks the program that takes what is held over its icon, and tells everyone of the end', () => {
  const tiles = new DropTiles();
  const [first, second] = [vi.fn(() => null), vi.fn((at: object | null) => at && 'notes')];
  tiles.add(first);
  const leave = tiles.add(second);
  const at = { x: 1, y: 2 };
  expect(tiles.over(at, () => true)).toBe('notes');
  expect(tiles.state()).toBe('notes');
  expect(tiles.over(at, () => false)).toBeNull();
  expect(tiles.state()).toBeNull();
  tiles.over(at, () => true);
  expect(tiles.over(null, () => true)).toBeNull();
  expect(tiles.state()).toBeNull();
  expect(first).toHaveBeenLastCalledWith(null);
  leave();
  expect(tiles.over(at, () => true)).toBeNull();
});
