/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { FRAME } from '@kgx/shell';
import type { ModelWindow } from '@kgx/spaces';
import {
  computeDesktopOcclusion,
  isCoveredBy,
  occluderRectsOf,
  subtractRect,
} from '../src/view/occlusion.js';

function makeWin(id: number, x: number, y: number, width: number, height: number): ModelWindow {
  const rect = { x, y, width, height };
  return {
    id,
    app: `app-${id}`,
    title: `App ${id}`,
    space: 'desk-1',
    rect,
    free: rect,
    zone: null,
    limits: { minWidth: 200, minHeight: 150 },
    resizable: true,
    floating: false,
    minimized: false,
  };
}

describe('desktop window and widget occlusion', () => {
  it('subtracts intersecting rectangles without overlap', () => {
    const rem = subtractRect(
      { x: 0, y: 0, width: 100, height: 100 },
      { x: 20, y: 20, width: 60, height: 60 },
    );
    const area = rem.reduce((sum, r) => sum + r.width * r.height, 0);
    expect(area).toBe(100 * 100 - 60 * 60);
    expect(rem).toHaveLength(4);
  });

  it('detects full coverage by the union of multiple windows', () => {
    const target = { x: 100, y: 100, width: 200, height: 200 };
    expect(isCoveredBy(target, [{ x: 100, y: 100, width: 100, height: 200 }])).toBe(false);
    expect(
      isCoveredBy(target, [
        { x: 100, y: 100, width: 100, height: 200 },
        { x: 200, y: 100, width: 100, height: 200 },
      ]),
    ).toBe(true);
  });

  it('excludes rounded corners and translucent backdrop sidebars from occluders', () => {
    const front = makeWin(1, 0, 0, 800, 600);
    const opaqueNoBackdrop = occluderRectsOf(front, undefined, FRAME.radius);
    // Corner pixel (2, 2) must not be treated as covered.
    expect(isCoveredBy({ x: 2, y: 2, width: 4, height: 4 }, opaqueNoBackdrop)).toBe(false);
    // Interior pixel is covered.
    expect(isCoveredBy({ x: 200, y: 200, width: 100, height: 100 }, opaqueNoBackdrop)).toBe(true);

    const withSidebar = occluderRectsOf(
      front,
      { wantsFrame: true, backdrop: [{ x: 0, y: 0, width: 220, height: 600 }] },
      FRAME.radius,
    );
    // Behind translucent sidebar or titlebar is NOT occluded.
    expect(isCoveredBy({ x: 50, y: 150, width: 40, height: 40 }, withSidebar)).toBe(false);
    expect(isCoveredBy({ x: 400, y: 10, width: 40, height: 20 }, withSidebar)).toBe(false);
    // Behind solid content pane IS occluded.
    expect(isCoveredBy({ x: 300, y: 150, width: 100, height: 100 }, withSidebar)).toBe(true);
  });

  it('marks fully buried windows occluded and leaves peeking windows visible', () => {
    const front = makeWin(3, 50, 50, 900, 700);
    const buried = makeWin(2, 120, 120, 600, 400);
    const peeking = makeWin(1, 20, 120, 600, 400);
    const result = computeDesktopOcclusion([front, buried, peeking], new Map());
    expect(result.occludedIds.has(2)).toBe(true);
    expect(result.occludedIds.has(1)).toBe(false);
    expect(result.occludedIds.has(3)).toBe(false);
  });

  it('keeps stationary buried windows occluded while skipping a dragged window', () => {
    const dragged = makeWin(4, 0, 0, 1200, 800);
    const front = makeWin(3, 50, 50, 900, 700);
    const buried = makeWin(2, 120, 120, 600, 400);
    const peeking = makeWin(1, 20, 120, 600, 400);
    const result = computeDesktopOcclusion(
      [dragged, front, buried, peeking],
      new Map(),
      undefined,
      4,
    );
    expect(result.occludedIds.has(4)).toBe(false);
    // `front` still covers `buried`, even though `dragged` is skipped as an occluder.
    expect(result.occludedIds.has(2)).toBe(true);
    // `peeking` is NOT covered by `dragged` while `dragged` is moving.
    expect(result.occludedIds.has(1)).toBe(false);
  });

  it('includes translucent backdrop regions in fullOccluders without adding them to opaque occluders', () => {
    const front = makeWin(1, 0, 0, 800, 600);
    const clients = new Map([
      [
        1,
        {
          wantsFrame: true,
          fullscreen: false,
          backdrop: [{ x: 0, y: 0, width: 240, height: 600 }],
        },
      ],
    ]);
    const result = computeDesktopOcclusion([front], clients);
    const behindSidebar = { x: 40, y: 80, width: 170, height: 170 };
    expect(isCoveredBy(behindSidebar, result.occluders)).toBe(false);
    expect(isCoveredBy(behindSidebar, result.fullOccluders)).toBe(true);
    // Widget sticking out past the window edge is NOT covered even in fullOccluders.
    expect(isCoveredBy({ x: -20, y: 80, width: 170, height: 170 }, result.fullOccluders)).toBe(
      false,
    );
  });
});
