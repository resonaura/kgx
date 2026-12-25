/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  carryRect,
  detach,
  fitSlot,
  moveRect,
  resizeRect,
  spreadWindows,
  stick,
  zoneAt,
  zoneRect,
  type FillZone,
  type Rect,
  type Screen,
} from '../src/index.js';
import { onPixels } from '../src/geometry.js';

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
});
const SCREEN: Screen = {
  id: 'one',
  frame: rect(0, 0, 1440, 900),
  insets: { top: 30, bottom: 80, left: 0, right: 0 },
  scale: 2,
};
const AREA = rect(0, 30, 1440, 790);

describe('zones', () => {
  it.each<[number, number, FillZone | null]>([
    [0, 400, 'left'],
    [1439, 400, 'right'],
    [2, 40, 'top-left'],
    [1438, 60, 'top-right'],
    [0, 890, 'bottom-left'],
    [1439, 899, 'bottom-right'],
    [700, 0, 'fill'],
    [700, 40, null],
    [700, 899, null],
    [30, 400, null],
  ])('at %i, %i the window goes to %s', (x, y, zone) => {
    expect(zoneAt(x, y, SCREEN)).toBe(zone);
  });

  it.each<[number, number, FillZone]>([
    [200, 450, 'left'],
    [200, 100, 'top-left'],
    [720, 500, 'fill'],
    [1300, 850, 'bottom-right'],
  ])('with the key held, at %i, %i it goes to %s', (x, y, zone) => {
    expect(zoneAt(x, y, SCREEN, true)).toBe(zone);
  });

  it.each<[FillZone, Rect]>([
    ['fill', rect(10, 40, 1420, 770)],
    ['left', rect(10, 40, 705, 770)],
    ['right', rect(725, 40, 705, 770)],
    ['top', rect(10, 40, 1420, 380)],
    ['bottom-right', rect(725, 430, 705, 380)],
  ])('%s leaves the gap around and between', (zone, expected) => {
    expect(zoneRect(zone, AREA, 10)).toEqual(expected);
  });

  it('fills an odd area without a hole when there is no gap', () => {
    const area = rect(0, 0, 1001, 701);
    const [left, right] = [zoneRect('left', area), zoneRect('right', area)];
    expect(left.x + left.width).toBe(right.x);
    expect(right.x + right.width).toBe(1001);
  });
});

describe('sizes and places', () => {
  const limits = { minWidth: 200, minHeight: 100, maxWidth: 600, maxHeight: 500 };

  it.each([
    ['e', 50, 0, rect(100, 100, 350, 200)],
    ['w', 500, 0, rect(200, 100, 200, 200)],
    ['w', -900, 0, rect(-200, 100, 600, 200)],
    ['n', 0, -300, rect(100, 30, 300, 270)],
    ['se', 10, 999, rect(100, 100, 310, 500)],
    ['nw', 20, 20, rect(120, 120, 280, 180)],
  ] as const)('the side %s moved by %i, %i', (edge, dx, dy, expected) => {
    expect(resizeRect(rect(100, 100, 300, 200), edge, dx, dy, limits, AREA)).toEqual(expected);
  });

  it('keeps a part of the title on the screen', () => {
    expect(moveRect(rect(0, 100, 300, 200), -900, -900, AREA)).toEqual(rect(-220, 30, 300, 200));
    expect(moveRect(rect(0, 100, 300, 200), 9000, 9000, AREA)).toEqual(rect(1360, 790, 300, 200));
  });

  it('puts a small window into the middle of its slot and a large one inside the area', () => {
    const slot = rect(720, 30, 720, 790);
    expect(fitSlot(slot, limits, AREA)).toEqual(rect(780, 175, 600, 500));
    expect(fitSlot(slot, { minWidth: 900, minHeight: 100 }, AREA)).toEqual(rect(540, 30, 900, 790));
  });

  it('stops at what is near, and only at that', () => {
    const other = rect(500, 100, 300, 300);
    expect(stick(rect(194, 200, 300, 200), [other], AREA)).toEqual(rect(200, 200, 300, 200));
    expect(stick(rect(180, 200, 300, 200), [other], AREA)).toEqual(rect(180, 200, 300, 200));
    // Its side is on the line of a window far above it.
    expect(stick(rect(194, 600, 300, 200), [other], AREA)).toEqual(rect(194, 600, 300, 200));
    expect(stick(rect(5, 36, 300, 200), [], AREA)).toEqual(rect(0, 30, 300, 200));
  });

  it('gives a window its own size under the pointer', () => {
    expect(detach(rect(0, 30, 1440, 790), { width: 400, height: 300 }, 720)).toEqual(
      rect(520, 30, 400, 300),
    );
  });

  it('carries a window to a smaller screen', () => {
    const to = rect(1440, 0, 800, 600);
    expect(carryRect(rect(1140, 30, 300, 200), AREA, to, limits)).toEqual(rect(1940, 0, 300, 200));
    expect(carryRect(rect(0, 30, 1400, 700), AREA, to, { minWidth: 0, minHeight: 0 })).toEqual(
      rect(1440, 0, 800, 600),
    );
  });

  it('puts neighbours on the same pixel of a screen with a fraction', () => {
    const [a, b] = [rect(0, 0, 333.4, 10), rect(333.4, 0, 333.4, 10)].map((entry) =>
      onPixels(entry, 1.5),
    );
    expect(a && a.x + a.width).toBeCloseTo(b?.x ?? NaN, 9);
    expect(((b?.x ?? 0) * 1.5) % 1).toBeCloseTo(0, 9);
  });
});

describe('spreadWindows', () => {
  const area = rect(0, 100, 1440, 700);
  const many = Array.from({ length: 9 }, (_, id) => ({
    id,
    rect: rect((id * 211) % 900, 30 + ((id * 97) % 400), 400 + ((id * 53) % 300), 300 + id * 20),
  }));

  it('shows every window whole, inside the area and beside the others', () => {
    const spread = spreadWindows(many, area);
    expect(spread).toHaveLength(9);
    for (const { rect: at, scale } of spread) {
      expect(scale).toBeLessThanOrEqual(1);
      expect(at.x).toBeGreaterThanOrEqual(area.x - 0.01);
      expect(at.y).toBeGreaterThanOrEqual(area.y - 0.01);
      expect(at.x + at.width).toBeLessThanOrEqual(1440.01);
      expect(at.y + at.height).toBeLessThanOrEqual(800.01);
      for (const other of spread) {
        const apart =
          other.rect === at ||
          at.x + at.width <= other.rect.x + 0.01 ||
          other.rect.x + other.rect.width <= at.x + 0.01 ||
          at.y + at.height <= other.rect.y + 0.01 ||
          other.rect.y + other.rect.height <= at.y + 0.01;
        expect(apart).toBe(true);
      }
    }
  });

  it('never makes a window larger, and has nothing to do for none', () => {
    expect(spreadWindows([{ id: 1, rect: rect(50, 60, 200, 100) }], area)[0]).toEqual({
      id: 1,
      rect: rect(620, 400, 200, 100),
      scale: 1,
    });
    expect(spreadWindows([], area)).toEqual([]);
  });
});
