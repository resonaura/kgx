/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import type { ImperativeLayerValues } from '@kgx/host';
import { dropIndex, movedTo, placeSlots, rowWidth, type DockSlot } from '../src/dock/geometry.js';
import { DockMotion } from '../src/dock/motion.js';
import {
  findCell,
  joinCells,
  leaveFolder,
  moveCell,
  reconcile,
  searchApps,
  settle,
  stepCell,
  type LaunchpadPages,
} from '../src/launchpad/layout.js';
import { createPinch } from '../src/launchpad/pinch.js';
import { DOCK_STRENGTH, dockGlass } from '../src/glass.js';
import { switcherSizes } from '../src/overlay/sizes.js';

describe('the row of a dock', () => {
  const slots: readonly DockSlot[] = [
    ...['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, width: 48 })),
    { id: 'line', width: 13, fixed: true },
    { id: 'f', width: 48 },
  ];
  const options = { gap: 4, max: 2, reach: 144 };

  it.each([false, true])('moves 16 tiles in one pass per tick (reduced motion: %s)', (still) => {
    vi.useFakeTimers();
    const motion = new DockMotion(() => still, vi.fn());
    const row = Array.from({ length: 16 }, (_, i) => ({ id: String(i), width: 48 }));
    const shape = { slots: row, gap: 4, tile: 48, paddingX: 10, max: 1.5, drawn: 1 };
    const moves = row.map(({ id }) => {
      const set = vi.fn<(values: ImperativeLayerValues) => void>();
      motion.layer(id)({ set });
      return set;
    });
    try {
      motion.update(shape);
      for (const set of moves) set.mockClear();
      motion.update({ ...shape, slots: row.toReversed() });
      for (const set of moves) expect(set).toHaveBeenCalledOnce();
      const first = () => moves[0]?.mock.lastCall?.[0].x;
      expect(first()).toBe(still ? 0 : -15 * 52);
      if (!still) {
        vi.advanceTimersToNextTimer();
        for (const set of moves) expect(set).toHaveBeenCalledTimes(2);
        expect(first()).toBeGreaterThan(-15 * 52);
        expect(first()).toBeLessThan(0);
      }
      vi.advanceTimersByTime(2000);
      for (const set of moves) expect(set.mock.lastCall?.[0].x).toBe(0);
      motion.update(shape);
      motion.dispose();
      for (const set of moves) set.mockClear();
      vi.advanceTimersByTime(2000);
      for (const set of moves) expect(set).not.toHaveBeenCalled();
    } finally {
      motion.dispose();
      vi.useRealTimers();
    }
  });

  it('keeps each shared lens aligned with the artwork and skips identical pointer samples', () => {
    const motion = new DockMotion(() => true, vi.fn());
    const shape = { slots, gap: 4, tile: 48, paddingX: 10, max: 2, drawn: 2, publishPlates: true };
    const set = vi.fn<(values: ImperativeLayerValues) => void>();
    motion.layer('b')({ set });
    motion.update(shape);
    expect(motion.readPlates().get('b')).toEqual({ x: 0, y: 0, size: 48 });
    const changed = vi.fn();
    const unsubscribe = motion.subscribePlates(changed);
    try {
      const layout = motion.point(65);
      const plate = motion.readPlates().get('b');
      expect(plate?.size).toBeGreaterThan(48);
      expect(plate?.y).toBeCloseTo((48 - (plate?.size ?? 0)) / 2);
      expect(set.mock.lastCall?.[0]).toEqual({
        x: plate?.x,
        y: plate?.y,
        scale: (plate?.size ?? 0) / 96,
      });
      changed.mockClear();
      set.mockClear();
      expect(motion.point(65)).toBe(layout);
      expect(set).not.toHaveBeenCalled();
      motion.update(shape);
      expect(changed).not.toHaveBeenCalled();
      motion.update({ ...shape, slots: slots.slice(2) });
      expect(motion.readPlates().has('b')).toBe(false);
      expect(changed).toHaveBeenCalledOnce();
    } finally {
      unsubscribe();
      motion.dispose();
    }
  });

  it('is at rest without strength', () => {
    const { places, left, right } = placeSlots(slots, 100, 0, options);
    expect([left, right]).toEqual([0, rowWidth(slots, 4)]);
    expect(places.map(({ scale }) => scale)).toEqual(slots.map(() => 1));
    expect(places[1]?.x).toBe(48 + 4 + 24);
  });

  it('keeps the point under the pointer where it is, at every strength', () => {
    for (let pointer = 0; pointer <= rowWidth(slots, 4); pointer += 3.7) {
      for (const strength of [0.2, 1]) {
        const { places } = placeSlots(slots, pointer, strength, options);
        let rest = 0;
        slots.forEach(({ width }, index) => {
          const place = places[index];
          if (place && pointer >= rest && pointer <= rest + width) {
            const at = place.x + (pointer - rest - width / 2) * place.scale;
            expect(at).toBeCloseTo(pointer, 6);
          }
          rest += width + 4;
        });
      }
    }
  });

  it('grows the tile under the pointer most, never a separator, and overlaps nothing', () => {
    const { places } = placeSlots(slots, 48 * 2.5 + 8, 1, options);
    expect(places[2]?.scale).toBeCloseTo(2, 6);
    expect(places[5]?.scale).toBe(1);
    places.slice(1).forEach((place, index) => {
      const before = places[index];
      const [mine, its] = [slots[index + 1], slots[index]];
      if (!before || !mine || !its) throw new Error('gap');
      const space = place.x - before.x - (mine.width * place.scale + its.width * before.scale) / 2;
      expect(space).toBeCloseTo(4, 6);
    });
  });

  it('finds the place of a dropped tile', () => {
    expect(dropIndex(slots, 'a', -20, 4)).toBe(0);
    expect(dropIndex(slots, 'a', 60, 4)).toBe(1);
    expect(dropIndex(slots, 'a', 9999, 4)).toBe(6);
    expect(movedTo(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c']);
  });
});

describe('the pages of a Launchpad', () => {
  const pages: LaunchpadPages = [['a', 'b', 'c'], ['d']];
  const folder = { folderId: 'f', name: 'Tools', perPage: 3 };

  it('passes on what a page has no room for', () => {
    expect(settle([['a', 'b', 'c', 'd'], ['e']], 3)).toEqual([
      ['a', 'b', 'c'],
      ['d', 'e'],
    ]);
    expect(settle([[], []], 3)).toEqual([[]]);
  });

  it('moves a cell between pages', () => {
    expect(moveCell(pages, 'd', { page: 0, index: 1 }, 3)).toEqual([['a', 'd', 'b'], ['c']]);
    expect(moveCell(pages, 'a', { page: 2, index: 0 }, 3)).toEqual([['b', 'c'], ['d'], ['a']]);
    expect(moveCell(pages, 'none', { page: 0, index: 0 }, 3)).toBe(pages);
  });

  it('makes a folder, fills it, and lets it go with its last but one program', () => {
    const made = joinCells(pages, 'b', 'a', folder);
    expect(made).toEqual([
      [{ kind: 'folder', id: 'f', name: 'Tools', apps: ['a', 'b'] }, 'c'],
      ['d'],
    ]);
    const filled = joinCells(made, 'd', 'f', folder);
    expect(filled[0]?.[0]).toMatchObject({ apps: ['a', 'b', 'd'] });
    expect(joinCells(filled, 'f', 'c', folder)).toBe(filled);
    expect(leaveFolder(made, 'f', 'a', 3)).toEqual([['b', 'a', 'c'], ['d']]);
  });

  it('follows what is installed', () => {
    const saved: LaunchpadPages = [
      ['gone', { kind: 'folder', id: 'f', name: 'x', apps: ['a', 'gone2'] }, 'b', 'b'],
    ];
    expect(reconcile(saved, ['a', 'b', 'new'], 9)).toEqual([['a', 'b', 'new']]);
  });

  it('walks over the edge of a page into the same row', () => {
    const grid = [Array.from({ length: 12 }), Array.from({ length: 5 })];
    expect(stepCell(grid, { page: 0, index: 6 }, 'ArrowRight', 7)).toEqual({ page: 1, index: 0 });
    expect(stepCell(grid, { page: 1, index: 0 }, 'ArrowLeft', 7)).toEqual({ page: 0, index: 6 });
    expect(stepCell(grid, { page: 0, index: 6 }, 'ArrowDown', 7)).toEqual({ page: 0, index: 11 });
    expect(stepCell(grid, { page: 1, index: 4 }, 'ArrowRight', 7)).toEqual({ page: 1, index: 4 });
  });

  it('searches by the beginning of a name first, without accents', () => {
    const apps = ['Photo Éditor', 'Editor', 'Terminal'].map((name) => ({ name }));
    expect(searchApps(apps, 'edit').map(({ name }) => name)).toEqual(['Editor', 'Photo Éditor']);
    expect(searchApps([{ name: 'Foot', keywords: ['shell'] }], 'she')).toHaveLength(1);
    expect(findCell([['a']], 'b')).toBeNull();
  });
});

describe('four fingers', () => {
  it('answer once for a gesture, and not for three', () => {
    const pinch = createPinch();
    expect(pinch({ phase: 'begin', fingers: 4, scale: 1 })).toBeNull();
    expect(pinch({ phase: 'update', fingers: 4, scale: 0.9 })).toBeNull();
    expect(pinch({ phase: 'update', fingers: 4, scale: 0.7 })).toBe('open');
    expect(pinch({ phase: 'update', fingers: 4, scale: 0.5 })).toBeNull();
    pinch({ phase: 'begin', fingers: 3, scale: 1 });
    expect(pinch({ phase: 'update', fingers: 3, scale: 0.5 })).toBeNull();
    pinch({ phase: 'begin', fingers: 4, scale: 1 });
    expect(pinch({ phase: 'end', fingers: 4, scale: 1.4 })).toBe('close');
  });
});

describe('the app switcher', () => {
  // Tiles that the system gave on a screen of 1440 points.
  it.each([
    [4, 128],
    [10, 127],
    [12, 105],
    [24, 49],
  ])('has for %i programs tiles of %i', (count, tile) => {
    expect(switcherSizes(count, 1440).tile).toBe(tile);
  });
});

describe('the glass of the dock', () => {
  it('is lightly backed and grows to frosted without hiding what is behind', () => {
    for (const dark of [false, true]) {
      const steps = [0, DOCK_STRENGTH, 0.5, 1].map((strength) => dockGlass(strength, dark));
      const blurs = steps.map(({ blur }) => blur);
      const tints = steps.map(({ tintOpacity }) => tintOpacity);
      expect(blurs).toEqual(blurs.toSorted((a, b) => a - b));
      expect(tints).toEqual(tints.toSorted((a, b) => a - b));
      expect(tints[1]).toBeLessThan(0.16);
      expect([blurs[3], tints[3]]).toEqual([16, 0.5]);
    }
    expect(dockGlass(7, true)).toEqual(dockGlass(1, true));
  });
});
