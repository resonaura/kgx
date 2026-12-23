/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import {
  containAdaptiveEnvironment,
  createAdaptiveEnvironment,
  fitByPriority,
  fitColumns,
  hitOutset,
  minimumTarget,
  navigationPanes,
  overlayPresentation,
  resolveAdaptive,
  roundInset,
  sameAdaptiveEnvironment,
  usableExtent,
  type InputCapabilities,
} from '../src/index.js';

const touch: InputCapabilities = { available: ['touch'], active: 'touch', hover: false };
const remote: InputCapabilities = { available: ['remote'], active: 'remote', hover: false };

const phone = createAdaptiveEnvironment({
  window: { width: 393, height: 852 },
  safeArea: { top: 59, right: 0, bottom: 34, left: 0 },
  device: 'phone',
  input: touch,
});
const tablet = createAdaptiveEnvironment({
  window: { width: 1180, height: 820 },
  safeArea: { top: 24, right: 0, bottom: 20, left: 0 },
  device: 'tablet',
  input: touch,
});

describe('the adaptive environment', () => {
  it('follows the container, not the device', () => {
    const sidebar = containAdaptiveEnvironment(tablet, { x: 0, y: 0, width: 280, height: 820 });
    expect(tablet.breakpoint).toBe('lg');
    expect(sidebar.breakpoint).toBe('xs');
    expect(sidebar.window).toEqual(tablet.window);
    expect(sidebar.device).toBe('tablet');
    expect(resolveAdaptive({ base: 1, md: 2 }, tablet)).toBe(2);
    expect(resolveAdaptive({ base: 1, md: 2 }, sidebar)).toBe(1);
  });

  it('gives a container only the insets that reach it', () => {
    const environment = createAdaptiveEnvironment({
      ...phone,
      safeArea: { top: 59, right: 10, bottom: 34, left: 10 },
      keyboard: 300,
    });
    const inside = containAdaptiveEnvironment(environment, {
      x: 20,
      y: 100,
      width: 300,
      height: 400,
    });
    expect(inside.safeArea).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(inside.keyboard).toBe(0);

    const bottom = containAdaptiveEnvironment(environment, {
      x: 0,
      y: 452,
      width: 393,
      height: 380,
    });
    expect(bottom.safeArea).toEqual({ top: 0, right: 10, bottom: 14, left: 10 });
    expect(bottom.keyboard).toBe(280);
    // The keyboard covers the home indicator; the two do not add up.
    expect(usableExtent(bottom)).toEqual({ width: 373, height: 100 });
  });

  it('never covers more of a scrolled page than the edge of the window does', () => {
    const environment = createAdaptiveEnvironment({
      ...phone,
      safeArea: { top: 59, right: 10, bottom: 34, left: 10 },
      keyboard: 0,
    });
    const page = { x: -5, y: -300, width: 403, height: 2000 };
    expect(containAdaptiveEnvironment(environment, page).safeArea).toEqual(environment.safeArea);
  });

  it('assumes a container of unknown position is clear of bars and folds', () => {
    const folded = createAdaptiveEnvironment({
      ...phone,
      keyboard: 300,
      fold: { x: 0, y: 400, width: 393, height: 0, occluding: false },
    });
    const inside = containAdaptiveEnvironment(folded, { width: 393, height: 852 });
    expect(inside.keyboard).toBe(0);
    expect(inside.safeArea.top).toBe(0);
    expect(inside.fold).toBeUndefined();
  });

  it('moves a fold into the coordinates of the container it crosses', () => {
    const environment = createAdaptiveEnvironment({
      window: { width: 900, height: 800 },
      fold: { x: 440, y: 0, width: 20, height: 800, occluding: true },
    });
    const right = containAdaptiveEnvironment(environment, {
      x: 400,
      y: 0,
      width: 500,
      height: 800,
    });
    expect(right.fold).toEqual({ x: 40, y: 0, width: 20, height: 800, occluding: true });
    const left = containAdaptiveEnvironment(environment, { x: 0, y: 0, width: 400, height: 800 });
    expect(left.fold).toBeUndefined();
  });

  it('survives impossible sizes', () => {
    const environment = createAdaptiveEnvironment({
      window: { width: Number.NaN, height: -4 },
      keyboard: Number.POSITIVE_INFINITY,
      textScale: 0,
    });
    expect(environment.window.width).toBeGreaterThan(0);
    expect(environment.window.height).toBe(0);
    expect(environment.keyboard).toBe(0);
    expect(environment.textScale).toBe(1);
    expect(
      usableExtent(containAdaptiveEnvironment(environment, { width: -1, height: 5 })).width,
    ).toBe(0);
  });

  it('ignores a sub-pixel wobble but not a change of type size', () => {
    const wobble = createAdaptiveEnvironment({ ...phone, window: { width: 393.3, height: 852 } });
    expect(sameAdaptiveEnvironment(phone, wobble)).toBe(true);
    expect(
      sameAdaptiveEnvironment(phone, createAdaptiveEnvironment({ ...phone, textScale: 1.2 })),
    ).toBe(false);
    expect(
      sameAdaptiveEnvironment(phone, createAdaptiveEnvironment({ ...phone, input: remote })),
    ).toBe(false);
    const { fold: _, ...flat } = phone;
    const folded = { ...flat, fold: { x: 0, y: 0, width: 1, height: 1, occluding: false } };
    expect(sameAdaptiveEnvironment(phone, folded)).toBe(false);
  });

  it('refines the breakpoint by input, then by device', () => {
    const tv = createAdaptiveEnvironment({
      window: { width: 960, height: 540 },
      device: 'tv',
      input: remote,
    });
    const value = { base: 'a', md: 'b', input: { remote: 'c' }, device: { tv: 'd' } };
    expect(resolveAdaptive({ base: 'a', md: 'b' }, tv)).toBe('b');
    expect(resolveAdaptive({ base: 'a', md: 'b', input: { remote: 'c' } }, tv)).toBe('c');
    expect(resolveAdaptive(value, tv)).toBe('d');
    expect(resolveAdaptive(value, phone)).toBe('a');
    expect(resolveAdaptive('plain', tv)).toBe('plain');
  });
});

describe('layout policies', () => {
  it('never gives a column less than its minimum unless there is only one', () => {
    for (let available = 0; available <= 2000; available += 7) {
      const { columns, columnWidth } = fitColumns({ available, min: 180, gap: 12, limit: 6 });
      expect(columns).toBeGreaterThanOrEqual(1);
      expect(columns).toBeLessThanOrEqual(6);
      if (columns > 1) expect(columnWidth).toBeGreaterThanOrEqual(180);
      expect(columns * columnWidth + (columns - 1) * 12).toBeLessThanOrEqual(available + 0.001);
    }
    expect(fitColumns({ available: 1000, min: 200, max: 240 })).toEqual({
      columns: 5,
      columnWidth: 200,
    });
    expect(fitColumns({ available: 390, min: 200, max: 240 })).toEqual({
      columns: 1,
      columnWidth: 240,
    });
  });

  it('moves the least important actions into the overflow', () => {
    const items = [
      { id: 'back', width: 40, pinned: true },
      { id: 'title', width: 120, priority: 3 },
      { id: 'share', width: 40 },
      { id: 'edit', width: 40, priority: 2 },
      { id: 'tiny', width: 4 },
    ];
    const options = { gap: 8, overflowWidth: 40 };
    expect(fitByPriority(items, { ...options, available: 276 }).overflow).toEqual([]);
    expect(fitByPriority(items, { ...options, available: 272 })).toEqual({
      visible: ['back', 'title', 'edit'],
      overflow: ['share', 'tiny'],
    });
    expect(fitByPriority(items, { ...options, available: 10 })).toEqual({
      visible: ['back'],
      overflow: ['title', 'share', 'edit', 'tiny'],
    });
    expect(fitByPriority([], { ...options, available: 0 })).toEqual({ visible: [], overflow: [] });
  });

  it('loses no action and keeps their order at any width', () => {
    const items = Array.from({ length: 9 }, (_, index) => ({
      id: String(index),
      width: 20 + ((index * 37) % 50),
      priority: index % 3,
    }));
    for (let available = 0; available < 700; available += 3) {
      const { visible, overflow } = fitByPriority(items, { available, gap: 6, overflowWidth: 32 });
      expect([...visible, ...overflow].toSorted()).toEqual(items.map((item) => item.id));
      expect(visible).toEqual(visible.toSorted());
      const kept = items.filter((item) => visible.includes(item.id));
      const lost = items.filter((item) => overflow.includes(item.id));
      const width = kept.reduce((sum, item) => sum + item.width + 6, overflow.length > 0 ? 32 : -6);
      if (kept.length > 0) expect(width).toBeLessThanOrEqual(available);
      expect(Math.min(9, ...kept.map((item) => item.priority))).toBeGreaterThanOrEqual(
        Math.max(-1, ...lost.map((item) => item.priority)),
      );
    }
  });

  it('chooses panes by usable room, type size and hinge', () => {
    expect(navigationPanes(phone)).toBe(1);
    expect(navigationPanes(tablet)).toBe(2);
    expect(navigationPanes(createAdaptiveEnvironment({ ...tablet, textScale: 1.8 }))).toBe(1);
    expect(
      navigationPanes(createAdaptiveEnvironment({ window: { width: 1600, height: 900 } })),
    ).toBe(3);
    const dual = createAdaptiveEnvironment({
      window: { width: 720, height: 540 },
      fold: { x: 350, y: 0, width: 20, height: 540, occluding: true },
    });
    expect(navigationPanes(dual)).toBe(2);
    expect(
      navigationPanes(
        createAdaptiveEnvironment({ window: { width: 900, height: 900 }, device: 'watch' }),
      ),
    ).toBe(1);
  });

  it('opens overlays where the reader can reach them', () => {
    expect(overlayPresentation(phone)).toBe('sheet');
    expect(overlayPresentation(tablet)).toBe('popover');
    const narrow = containAdaptiveEnvironment(tablet, { width: 320, height: 700 });
    expect(overlayPresentation(narrow)).toBe('sheet');
    const narrowMouse = createAdaptiveEnvironment({ window: { width: 400, height: 700 } });
    expect(overlayPresentation(narrowMouse)).toBe('popover');
    expect(overlayPresentation(createAdaptiveEnvironment({ device: 'tv', input: remote }))).toBe(
      'panel',
    );
    expect(overlayPresentation(createAdaptiveEnvironment({ device: 'watch' }))).toBe('fullscreen');
  });

  it('sizes targets for every method that may be used, apart from what is painted', () => {
    const hybrid: InputCapabilities = {
      available: ['pointer', 'touch'],
      active: 'pointer',
      hover: true,
    };
    expect(minimumTarget({ input: hybrid })).toBe(44);
    expect(minimumTarget({ input: remote })).toBe(56);
    expect(hitOutset({ width: 20, height: 60 }, { input: touch })).toEqual({
      horizontal: 12,
      vertical: 0,
    });
    // Android asks for 48 where iOS is content with 44.
    expect(hitOutset({ width: 20, height: 60 }, { input: touch }, 48)).toEqual({
      horizontal: 14,
      vertical: 0,
    });
  });

  it('keeps every row corner inside a round screen', () => {
    for (let y = 0; y <= 180; y += 10) {
      const inset = roundInset(200, y, 20);
      const farthest = Math.max(Math.abs(y - 100), Math.abs(y + 20 - 100));
      expect(Math.hypot(100 - inset, farthest)).toBeLessThanOrEqual(100.001);
    }
    expect(roundInset(200, 90, 20)).toBeLessThan(1);
    expect(roundInset(0, 0, 10)).toBe(0);
  });
});
