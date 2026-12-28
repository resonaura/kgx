/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { DOCK, rowWidth, type DockSlot } from '@kgx/shell';
import {
  createDesktop,
  hideApp,
  minimizeWindow,
  openWindow,
  type DesktopState,
  type Rect,
  type Screen,
} from '@kgx/spaces';
import type { DesktopShell, ShellState } from '../../src/core/shell.js';
import { allowsTrashWallpaperTint } from '../../src/core/wallpapers.js';
import { createMemoryStore, MockDesktop } from '../../src/mocks/index.js';
import { computeTrashSplitSlices } from '../../src/programs/trash/adaptive.js';
import { TRASH_GLASS_WGSL } from '../../src/programs/trash/glass.js';
import {
  measureTrashCoverage,
  sameTrashCoverage,
  trashIconPicture,
  trashTileRect,
} from '../../src/programs/trash/index.js';
import { screen } from '../fixtures/screen.js';

const SCREEN: Screen = {
  id: 'main',
  frame: { x: 0, y: 0, width: 1280, height: 800 },
  scale: 1,
  insets: { top: 28, bottom: 78, left: 0, right: 0 },
};

const TRASH_RECT: Rect = { x: 900, y: 724, width: 56, height: 56 };

function makeViewState(
  desktop: DesktopState,
  view: ShellState['view'] = 'desk',
): Pick<ShellState, 'desktop' | 'view'> {
  return { desktop, view };
}

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  document.body.replaceChildren();
});

describe('content-aware Trash glass shader', () => {
  it('declares adaptive chroma uniforms and neutral smoke fallback in TRASH_GLASS_WGSL', () => {
    expect(TRASH_GLASS_WGSL).toContain('let adaptive_chroma = clamp(input.params[1].z, 0.0, 1.0);');
    expect(TRASH_GLASS_WGSL).toContain('chroma_signal');
    expect(TRASH_GLASS_WGSL).toContain('neutral_smoke');
  });

  it('enables adaptiveChroma strictly in Clear Dark with wallpaper wash', () => {
    const clearDarkWash = trashIconPicture(true, {
      appearance: 'clear',
      tint: 'automatic',
      dark: true,
      wash: '#c86428',
    });
    expect(clearDarkWash.glassShape?.adaptiveChroma).toBe(1);

    const clearDarkNoWash = trashIconPicture(true, {
      appearance: 'clear',
      tint: 'automatic',
      dark: true,
    });
    expect(clearDarkNoWash.glassShape?.adaptiveChroma).toBeUndefined();

    const clearLight = trashIconPicture(true, {
      appearance: 'clear',
      tint: 'automatic',
      dark: false,
      wash: '#c86428',
    });
    expect(clearLight.glassShape?.adaptiveChroma).toBeUndefined();

    const tintedDark = trashIconPicture(true, {
      appearance: 'tinted',
      tint: 'blue',
      dark: true,
      wash: '#c86428',
    });
    expect(tintedDark.glassShape?.adaptiveChroma).toBeUndefined();
    expect(tintedDark.glassShape?.tintOpacity).toBe(0.78);
  });
});

describe('Trash tile geometry and window overlap detection', () => {
  it('computes resting Trash tile coordinates matching Dock layout', () => {
    const tile = 56;
    const part = tile / DOCK.tile;
    const slots: DockSlot[] = [
      { id: 'launchpad', width: tile },
      { id: 'files', width: tile },
      { id: 'sep:shelf', width: DOCK.separator * part, fixed: true },
      { id: 'trash', width: tile },
    ];
    const rect = trashTileRect(SCREEN.frame, tile, slots, 6);
    const full = rowWidth(slots, DOCK.gap * part);
    expect(rect.x).toBeCloseTo((SCREEN.frame.width + full) / 2 - tile, 5);
    expect(rect.y).toBeCloseTo(SCREEN.frame.height - 6 - DOCK.baseline * part - tile, 5);
    expect(rect.width).toBe(tile);
    expect(rect.height).toBe(tile);
  });

  it('returns wallpaper when uncovered, bare, minimized, hidden, or in overview', () => {
    const base = createDesktop([SCREEN]);
    expect(measureTrashCoverage(makeViewState(base), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'wallpaper',
    });

    const far = openWindow(base, {
      id: 1,
      app: 'notes',
      title: 'Notes',
      rect: { x: 40, y: 60, width: 400, height: 300 },
    });
    expect(measureTrashCoverage(makeViewState(far), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'wallpaper',
    });

    const over = openWindow(base, {
      id: 2,
      app: 'notes',
      title: 'Notes',
      rect: { x: 860, y: 700, width: 200, height: 120 },
    });
    expect(measureTrashCoverage(makeViewState(over), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'monochrome',
    });
    expect(
      measureTrashCoverage(makeViewState(minimizeWindow(over, 2)), SCREEN.id, TRASH_RECT),
    ).toEqual({ kind: 'wallpaper' });
    expect(
      measureTrashCoverage(makeViewState(hideApp(over, 'notes')), SCREEN.id, TRASH_RECT),
    ).toEqual({ kind: 'wallpaper' });
    expect(
      measureTrashCoverage(makeViewState({ ...over, bare: true }), SCREEN.id, TRASH_RECT),
    ).toEqual({ kind: 'wallpaper' });
    expect(measureTrashCoverage(makeViewState(over, 'overview'), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'wallpaper',
    });
  });

  it('detects halfway left, right, top, and bottom window overlaps cleanly', () => {
    const base = createDesktop([SCREEN]);

    const leftHalf = openWindow(base, {
      id: 1,
      app: 'fonts',
      title: 'Fonts',
      rect: { x: 500, y: 400, width: 428, height: 420 },
    });
    expect(measureTrashCoverage(makeViewState(leftHalf), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'edge',
      side: 'left',
      split: 0.5,
    });

    const rightHalf = openWindow(base, {
      id: 2,
      app: 'fonts',
      title: 'Fonts',
      rect: { x: 928, y: 400, width: 320, height: 420 },
    });
    expect(measureTrashCoverage(makeViewState(rightHalf), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'edge',
      side: 'right',
      split: 0.5,
    });

    const topHalf = openWindow(base, {
      id: 3,
      app: 'fonts',
      title: 'Fonts',
      rect: { x: 700, y: 300, width: 400, height: 452 },
    });
    expect(measureTrashCoverage(makeViewState(topHalf), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'edge',
      side: 'top',
      split: 0.5,
    });

    const bottomHalf = openWindow(base, {
      id: 4,
      app: 'fonts',
      title: 'Fonts',
      rect: { x: 700, y: 752, width: 400, height: 120 },
    });
    expect(measureTrashCoverage(makeViewState(bottomHalf), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'edge',
      side: 'bottom',
      split: 0.5,
    });
  });

  it('detects all four corner overlaps and multi-window pinch blends', () => {
    const base = createDesktop([SCREEN]);

    const topLeft = openWindow(base, {
      id: 1,
      app: 'finder',
      title: 'Finder',
      rect: { x: 600, y: 400, width: 328, height: 352 },
    });
    expect(measureTrashCoverage(makeViewState(topLeft), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'corner',
      corner: 'top-left',
      splitX: 0.5,
      splitY: 0.5,
    });

    const topRight = openWindow(base, {
      id: 2,
      app: 'finder',
      title: 'Finder',
      rect: { x: 928, y: 400, width: 300, height: 352 },
    });
    expect(measureTrashCoverage(makeViewState(topRight), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'corner',
      corner: 'top-right',
      splitX: 0.5,
      splitY: 0.5,
    });

    const leftSlice = openWindow(base, {
      id: 3,
      app: 'a',
      title: 'A',
      rect: { x: 700, y: 700, width: 214, height: 120 },
    });
    const pinched = openWindow(leftSlice, {
      id: 4,
      app: 'b',
      title: 'B',
      rect: { x: 942, y: 700, width: 200, height: 120 },
    });
    expect(measureTrashCoverage(makeViewState(pinched), SCREEN.id, TRASH_RECT)).toEqual({
      kind: 'blend',
      exposure: 0.5,
    });

    expect(
      sameTrashCoverage(
        { kind: 'edge', side: 'left', split: 0.5 },
        { kind: 'edge', side: 'left', split: 0.5 },
      ),
    ).toBe(true);
    expect(
      sameTrashCoverage(
        { kind: 'edge', side: 'left', split: 0.5 },
        { kind: 'edge', side: 'left', split: 0.52 },
      ),
    ).toBe(false);
  });

  it('produces valid bounded slices for every edge and corner split', () => {
    const size = 56;
    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      for (const split of [0.05, 0.5, 0.95]) {
        const slices = computeTrashSplitSlices({ kind: 'edge', side, split }, size);
        expect(slices).toHaveLength(2);
        for (const s of slices) {
          expect(s.left).toBeGreaterThanOrEqual(-0.001);
          expect(s.top).toBeGreaterThanOrEqual(-0.001);
          expect(s.left + s.width).toBeLessThanOrEqual(size + 0.001);
          expect(s.top + s.height).toBeLessThanOrEqual(size + 0.001);
        }
      }
    }
    for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const) {
      const slices = computeTrashSplitSlices(
        { kind: 'corner', corner, splitX: 0.5, splitY: 0.5 },
        size,
      );
      expect(slices).toHaveLength(3);
      for (const s of slices) {
        expect(s.left).toBeGreaterThanOrEqual(-0.001);
        expect(s.top).toBeGreaterThanOrEqual(-0.001);
        expect(s.left + s.width).toBeLessThanOrEqual(size + 0.001);
        expect(s.top + s.height).toBeLessThanOrEqual(size + 0.001);
      }
    }
  });
});

describe('live Dock Trash content-aware rendering', () => {
  it('switches between wallpaper, split, and monochrome layers as a window moves across Trash', () => {
    let mountedShell: DesktopShell | null = null;
    const page = screen(
      <MockDesktop
        store={createMemoryStore()}
        startMs={0}
        screens={[{ id: SCREEN.id, frame: SCREEN.frame, scale: 1 }]}
        wishes={{
          dark: true,
          icons: 'clear',
          shade: 'dark',
          wallpaper: 'glide-copper',
          tintWindows: true,
          dock: {
            side: 'bottom',
            apps: ['files', 'notes'],
            tile: 56,
            magnification: 1,
            autoHide: false,
          },
        }}
        onReady={(made) => {
          mountedShell = made;
        }}
      />,
    );
    cleanup.push(() => page.close());

    const shell = mountedShell as DesktopShell | null;
    if (!shell) throw new Error('Shell did not mount');

    // Initially no window touches Trash -> wallpaper-tinted foreground with all 3 image slots mounted.
    const fg = page.all('[data-kgx-kind="trash-adaptive-fg"]')[0];
    expect(fg?.getAttribute('data-coverage')).toBe('wallpaper');
    const initialImages = [...(fg?.querySelectorAll('img') ?? [])];
    expect(initialImages).toHaveLength(3);
    expect(page.all('[data-kgx-kind="trash-slot-washed-a"]')[0]?.getAttribute('data-active')).toBe(
      'true',
    );
    expect(page.all('[data-kgx-kind="trash-slot-mono"]')[0]?.getAttribute('data-active')).toBe(
      'false',
    );

    // Compute exact resting Trash tile rect matching ScreenDock's slots.
    const part = 56 / DOCK.tile;
    const slots: DockSlot[] = [
      { id: 'launchpad', width: 56 },
      { id: 'files', width: 56 },
      { id: 'notes', width: 56 },
      { id: 'sep:shelf', width: DOCK.separator * part, fixed: true },
      { id: 'trash', width: 56 },
    ];
    const rect = trashTileRect(SCREEN.frame, 56, slots, 6);

    // Slide a window halfway over the left side of Trash.
    act(() => {
      shell.act((state) =>
        openWindow(state, {
          id: 101,
          app: 'notes',
          title: 'Notes',
          rect: { x: rect.x - 200, y: rect.y - 200, width: 200 + rect.width / 2, height: 320 },
        }),
      );
    });
    expect(fg?.getAttribute('data-coverage')).toBe('edge');
    expect(page.all('[data-kgx-kind="trash-slot-mono"]')[0]?.getAttribute('data-active')).toBe(
      'true',
    );
    expect(page.all('[data-kgx-kind="trash-slot-washed-a"]')[0]?.getAttribute('data-active')).toBe(
      'true',
    );

    // Push the window completely across Trash via live drag -> pure monochrome, same <img> nodes!
    act(() => {
      const from = { x: rect.x - 50, y: rect.y - 180 };
      const to = { x: rect.x + 50, y: rect.y - 180 };
      shell.drag(101, { phase: 'start', from, to: from, alt: false, free: false });
      shell.drag(101, { phase: 'move', from, to, alt: false, free: false });
    });
    expect(fg?.getAttribute('data-coverage')).toBe('monochrome');
    expect(page.all('[data-kgx-kind="trash-slot-mono"]')[0]?.getAttribute('data-active')).toBe(
      'true',
    );
    expect(page.all('[data-kgx-kind="trash-slot-washed-a"]')[0]?.getAttribute('data-active')).toBe(
      'false',
    );

    // End drag, then minimize the window -> returns cleanly to wallpaper tint without remounting any <img>.
    act(() => {
      const from = { x: rect.x - 50, y: rect.y - 180 };
      const to = { x: rect.x + 50, y: rect.y - 180 };
      shell.drag(101, { phase: 'end', from, to, alt: false, free: false });
      shell.act((state) => minimizeWindow(state, 101));
    });
    expect(fg?.getAttribute('data-coverage')).toBe('wallpaper');
    const finalImages = [...(fg?.querySelectorAll('img') ?? [])];
    expect(finalImages).toHaveLength(3);
    for (let i = 0; i < 3; i += 1) {
      expect(finalImages[i]).toBe(initialImages[i]);
    }

    // Switching to a photographic wallpaper keeps Trash clean monochrome (no adaptive tint layer).
    act(() => {
      shell.wish({ wallpaper: 'pacific-lake-louise' });
    });
    expect(page.all('[data-kgx-kind="trash-adaptive-fg"]')).toHaveLength(0);

    // Switching back to Glide Copper re-enables content-aware tinting.
    act(() => {
      shell.wish({ wallpaper: 'glide-copper' });
    });
    expect(page.all('[data-kgx-kind="trash-adaptive-fg"]')).toHaveLength(1);
  });

  it('allows Trash wallpaper tinting only for Glide and vivid non-photo wallpapers', () => {
    for (const id of [
      'glide-ocean',
      'glide-copper',
      'glide-forest',
      'glide-iris',
      'glide-petrol',
      'glide-slate',
      'dawn',
      'solstice',
      'dune',
      'yuzu',
      'sea',
      'aurora',
      'blush',
      'solid-cobalt',
      'solid-indigo',
      'solid-pine',
      'solid-terracotta',
      'solid-plum',
    ]) {
      expect(allowsTrashWallpaperTint(id), id).toBe(true);
    }

    for (const id of [
      'glide-graphite',
      'stone',
      'solid-sand',
      'solid-graphite',
      'solid-midnight',
      'pacific-moraine-lake',
      'pacific-lake-louise',
      'pacific-sunset-pass',
      'pacific-wedgemount-lake',
      'pacific-the-lions',
      'pacific-point-atkinson',
      'pacific-vancouver-island',
      'pacific-cascade-falls',
      'pacific-helmcken-falls',
      'pacific-whale-fluke',
    ]) {
      expect(allowsTrashWallpaperTint(id), id).toBe(false);
    }
  });
});
