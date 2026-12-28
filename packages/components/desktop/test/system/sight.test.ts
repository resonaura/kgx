/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WISHES, readWishes } from '../../src/core/wishes.js';
import {
  chain,
  filterColors,
  invertedColors,
  PLAIN,
  warmColors,
  type ColorMatrix,
} from '../../src/system/colors.js';
import { startSight } from '../../src/system/sight-clock.js';
import {
  nightNow,
  screenColors,
  SIGHT,
  switchNight,
  type NightWishes,
  type SightWishes,
} from '../../src/system/sight.js';

const paint = (matrix: ColorMatrix, [r, g, b]: readonly [number, number, number]) =>
  [0, 5, 10].map((row) => {
    const [x = 0, y = 0, z = 0, , shift = 0] = matrix.slice(row, row + 5);
    return x * r + y * g + z * b + shift;
  });
const close = (actual: readonly number[], wanted: readonly number[]): void =>
  actual.forEach((part, index) => expect(part).toBeCloseTo(wanted[index] ?? 0, 2));
const at = (hours: number, minutes = 0) => new Date(2026, 5, 10, hours, minutes);
const night = (change: Partial<NightWishes>): NightWishes => ({ ...SIGHT.night, ...change });
const { solar } = WISHES;

describe('the colours of the screen', () => {
  it('leaves grey as it is with every filter for eyes', () => {
    for (const kind of ['grayscale', 'protanopia', 'deuteranopia', 'tritanopia'] as const)
      close(paint(filterColors(kind, 1), [0.5, 0.5, 0.5]), [0.5, 0.5, 0.5]);
  });

  it('puts what red and green differ by where people with protanopia see it', () => {
    const helped = filterColors('protanopia', 1);
    const apart = (matrix: ColorMatrix) => {
      const [red, green] = [paint(matrix, [0.6, 0.3, 0.3]), paint(matrix, [0.3, 0.6, 0.3])];
      return Math.abs((red[2] ?? 0) - (green[2] ?? 0));
    };
    expect(apart(PLAIN)).toBeCloseTo(0);
    expect(apart(helped)).toBeGreaterThan(0.1);
  });

  it('is warm at night: less blue than green, and red stays', () => {
    const [r = 0, g = 0, b = 0] = paint(warmColors(1), [1, 1, 1]);
    expect(r).toBe(1);
    expect(b).toBeLessThan(g);
    expect(g).toBeLessThan(1);
    close(paint(warmColors(0), [1, 1, 1]), [1, 1, 1]);
  });

  it('inverts, and keeps the hue where it is smart about it', () => {
    close(paint(invertedColors(false), [1, 0, 0]), [0, 1, 1]);
    close(paint(invertedColors(true), [1, 1, 1]), [0, 0, 0]);
    const [r = 0, g = 0] = paint(invertedColors(true), [0.8, 0.2, 0.2]);
    expect(r).toBeGreaterThan(g);
  });

  it('has nothing to do for a person who changed nothing, and one matrix for all else', () => {
    expect(screenColors(SIGHT, false)).toBeNull();
    const both = screenColors({ ...SIGHT, invert: 'classic' }, true);
    expect(both).toEqual(chain(invertedColors(false), warmColors(0.5)));
  });
});

describe('the schedule of the night', () => {
  it('goes over midnight', () => {
    const own = night({ mode: 'custom', from: 22 * 60, to: 7 * 60 });
    expect(nightNow(own, solar, at(23))).toEqual({ on: true, next: new Date(2026, 5, 11, 7) });
    expect(nightNow(own, solar, at(6, 59)).on).toBe(true);
    expect(nightNow(own, solar, at(7)).on).toBe(false);
    expect(nightNow(own, solar, at(12)).next).toEqual(at(22));
  });

  it('is what the person says until the schedule changes', () => {
    const own = night({ mode: 'custom' });
    const early = switchNight(own, solar, true, at(20));
    expect(nightNow(early, solar, at(21)).on).toBe(true);
    expect(early.byHand?.until).toBe(at(22).getTime());
    const off = switchNight(own, solar, false, at(23));
    expect(nightNow(off, solar, at(23, 30)).on).toBe(false);
    // The next evening it begins by itself again.
    expect(nightNow(off, solar, new Date(2026, 5, 11, 23)).on).toBe(true);
  });

  it('ends by itself in the morning where there is no schedule', () => {
    const on = switchNight(night({}), solar, true, at(14));
    const until = new Date(on.byHand?.until ?? 0);
    expect(until.getTime()).toBeGreaterThan(at(23).getTime());
    expect(until.getTime() - at(14).getTime()).toBeLessThan(24 * 3_600_000);
    expect(nightNow(on, solar, new Date(until.getTime() + 1)).on).toBe(false);
  });

  it('is read from a file with care', () => {
    const read = readWishes({
      sight: { night: { from: -4, warmth: 9 }, invert: 'loud', dim: true },
    });
    expect(read.sight).toEqual({ ...SIGHT, dim: true });
  });
});

describe('the clock behind it', () => {
  beforeEach(() => void vi.useFakeTimers({ now: at(21, 59) }));
  afterEach(() => void vi.useRealTimers());

  it('changes the screen when the hour comes, and gives its colours back at the end', () => {
    let sight: SightWishes = { ...SIGHT, night: night({ mode: 'custom' }) };
    const told: (ColorMatrix | null)[] = [];
    let listener = (): void => undefined;
    const stop = startSight(
      {
        wishes: () => ({ sight, solar }),
        subscribe: (next) => {
          listener = next;
          return () => undefined;
        },
      },
      { setColors: (colors) => void told.push(colors) },
    );
    expect(told).toEqual([]);
    vi.advanceTimersByTime(61_000);
    expect(told).toEqual([warmColors(0.5).map((part) => expect.closeTo(part))]);
    sight = { ...sight, night: night({ mode: 'off' }) };
    listener();
    expect(told.at(-1)).toBeNull();
    sight = { ...sight, dim: true };
    listener();
    stop();
    expect(told).toHaveLength(4);
    expect(told.at(-1)).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
