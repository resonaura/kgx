/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  createMacGestureDecodeState,
  decodeMacDockSwipe,
  formatMacChord,
  isMacSystemReservedChord,
  isVmReleaseChord,
} from '../src/macos-tap.js';
import { clampPointToRect, cocoaRectToQuartzRect } from '../src/pointer-capture.js';

describe('pointer capture geometry and macOS VM tap decoding', () => {
  it('clamps out-of-bounds pointer positions inside the host window inset', () => {
    const rect = { left: 100, top: 200, right: 900, bottom: 800 };
    expect(clampPointToRect({ x: 500, y: 400 }, rect, 2)).toEqual({
      x: 500,
      y: 400,
      clamped: false,
    });
    expect(clampPointToRect({ x: 50, y: 950 }, rect, 2)).toEqual({
      x: 102,
      y: 798,
      clamped: true,
    });
  });

  it('converts Cocoa bottom-left screen rects to Quartz top-left rects', () => {
    const cocoa = { origin: { x: 120, y: 180 }, size: { width: 1280, height: 800 } };
    expect(cocoaRectToQuartzRect(cocoa, 1117)).toEqual({
      left: 120,
      top: 137,
      right: 1400,
      bottom: 937,
    });
  });

  it('formats macOS hardware keycodes and detects system-reserved and release chords', () => {
    const CMD = 1 << 20;
    const CTRL = 1 << 18;
    const ALT = 1 << 19;
    const SHIFT = 1 << 17;

    expect(formatMacChord(48, CMD)).toBe('super-tab');
    expect(formatMacChord(48, CMD | SHIFT)).toBe('shift-super-tab');
    expect(formatMacChord(49, CMD)).toBe('super-space');
    expect(formatMacChord(126, CTRL)).toBe('ctrl-up');
    expect(formatMacChord(131, 0)).toBe('f4'); // Launchpad key
    expect(formatMacChord(160, 0)).toBe('f3'); // Mission Control key

    expect(isMacSystemReservedChord('super-tab')).toBe(true);
    expect(isMacSystemReservedChord('super-space')).toBe(true);
    expect(isMacSystemReservedChord('ctrl-up')).toBe(true);
    expect(isMacSystemReservedChord('f4')).toBe(true);
    expect(isMacSystemReservedChord('super-c')).toBe(false);

    expect(isVmReleaseChord(5, CTRL | ALT)).toBe(true); // Ctrl+Option+G
    expect(isVmReleaseChord(53, CTRL | ALT)).toBe(true); // Ctrl+Option+Esc
    expect(isVmReleaseChord(5, CTRL | ALT | CMD)).toBe(false);
  });

  it('decodes macOS DockSwipe (Launchpad pinch, Mission Control, Spaces) into DesktopGesture events', () => {
    const state = createMacGestureDecodeState();
    // 4-finger Apps/Launchpad pinch in (real macOS trace: hid=23, motion=3, cumulative positive progress)
    expect(decodeMacDockSwipe(23, 3, 0.0286, 0, 1, state)).toEqual([{ type: 'begin' }]);
    const pinchMid = decodeMacDockSwipe(23, 3, 0.255, 0, 2, state);
    expect(pinchMid[0]?.type).toBe('pinch');
    if (pinchMid[0]?.type === 'pinch') expect(pinchMid[0].scale).toBeCloseTo(0.745, 4);
    const pinchDeep = decodeMacDockSwipe(23, 3, 0.4599, 0, 2, state);
    expect(pinchDeep[0]?.type).toBe('pinch');
    if (pinchDeep[0]?.type === 'pinch') expect(pinchDeep[0].scale).toBeCloseTo(0.5401, 4);
    expect(decodeMacDockSwipe(23, 3, 0.4599, 0, 4, state)).toEqual([{ type: 'end' }]);

    // Spread-out (negative progress) yields scale > 1 to close Apps/Launchpad
    expect(decodeMacDockSwipe(23, 3, 0, 0, 1, state)).toEqual([{ type: 'begin' }]);
    expect(decodeMacDockSwipe(23, 3, -0.35, 0, 2, state)).toEqual([{ type: 'pinch', scale: 1.35 }]);
    expect(decodeMacDockSwipe(23, 3, 0, 0, 4, state)).toEqual([{ type: 'end' }]);

    // 3-finger vertical swipe up -> negative y (Mission Control / Overview)
    expect(decodeMacDockSwipe(23, 2, 0, 0, 1, state)).toEqual([{ type: 'begin' }]);
    expect(decodeMacDockSwipe(23, 2, 0.25, 0, 2, state)).toEqual([{ type: 'swipe', x: 0, y: -80 }]);
    expect(decodeMacDockSwipe(23, 2, 0, 0, 8, state)).toEqual([{ type: 'cancel' }]);

    // 2-finger regular zoom (hidType=8 or hidType=32) is NOT swallowed as a Dock gesture
    expect(decodeMacDockSwipe(8, 3, -0.2, 0, 2, state)).toEqual([]);
    expect(decodeMacDockSwipe(32, 0, 0, 0.25, 2, state)).toEqual([]);
  });
});
