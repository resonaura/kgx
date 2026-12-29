/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import type { PixelArea, ScreenPort, ScreenState } from '../../src/core/screen/port.js';
import { createValue } from '../../src/core/value.js';
import {
  areaAround,
  copied,
  LENS,
  meanOf,
  partsIn,
  sideOf,
  written,
  ZOOMS,
} from '../../src/programs/meter/color.js';
import { meterMenus } from '../../src/programs/meter/menus.js';
import { MeterSession } from '../../src/programs/meter/session.js';

/** Red grows to the right, green downwards. */
function picture({ x, y, width, height }: PixelArea, size = 200) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row += 1)
    for (let at = 0; at < width; at += 1) {
      const [left, top] = [x + at, y + row];
      if (left < 0 || top < 0 || left >= size || top >= size) continue;
      pixels.set([left, top, 7, 255], (row * width + at) * 4);
    }
  return { width, height, pixels };
}
function open(state: Partial<ScreenState> = {}, store?: { text: string | null }) {
  const value = createValue<ScreenState>({
    access: 'open',
    width: 200,
    height: 200,
    scale: 2,
    space: 'srgb',
    ...state,
  });
  let at = { x: 100, y: 50 };
  const read = vi.fn(async (area: PixelArea) => picture(area));
  const screen: ScreenPort = {
    state: value.state,
    subscribe: value.subscribe,
    read,
    pointer: () => at,
    release: vi.fn(),
    pick: () => Promise.resolve([1, 0.5, 0]),
  };
  const copy = vi.fn();
  const above = vi.fn();
  const session = new MeterSession(
    screen,
    { copy, above, copyPicture: vi.fn(() => Promise.resolve()) },
    store && { load: () => store.text, save: (text) => void (store.text = text) },
  );
  return { session, screen, read, copy, above, move: (x: number, y: number) => (at = { x, y }) };
}

describe('the numbers of a colour', () => {
  it('are those of the pixel itself where the opening has one', () => {
    for (const value of [0, 1, 17, 128, 254, 255]) {
      const pixels = new Uint8ClampedArray([value, value, value, 255]);
      const mean = meanOf({ width: 1, height: 1, pixels }, 1, 'srgb');
      expect(written(mean?.[0] ?? -1, 'native', 'decimal', 'en')).toBe(String(value));
    }
  });
  it('are the mean of the light and not of its codes', () => {
    const pixels = new Uint8ClampedArray(9 * 4).fill(255);
    // One white pixel in nine; the others are black.
    for (let at = 1; at < 9; at += 1) pixels.set([0, 0, 0, 255], at * 4);
    const mean = meanOf({ width: 3, height: 3, pixels }, 3, 'srgb');
    expect((mean?.[0] ?? 0) * 255).toBeCloseTo(94, 0);
    expect(meanOf({ width: 3, height: 3, pixels }, 1, 'srgb')?.[0]).toBe(0);
  });
  it('leave out what is beyond the edge of the screen', () => {
    const area = areaAround({ x: 0, y: 0 }, 5);
    expect(area).toEqual({ x: -2, y: -2, width: 5, height: 5 });
    const mean = meanOf(picture(area), 5, 'srgb');
    expect((mean?.[2] ?? 0) * 255).toBeCloseTo(7, 5);
    expect(meanOf(picture(areaAround({ x: -50, y: 0 }, 5)), 5, 'srgb')).toBeNull();
  });
  it('are told in other spaces and in other ways', () => {
    const red = partsIn([1, 0, 0], 'srgb', 'p3');
    expect(red.map((part) => written(part, 'p3', 'decimal', 'en'))).toEqual(['234', '51', '35']);
    expect(copied(red, 'p3', 'hex')).toBe('#EA3323');
    expect(written(red[0], 'p3', 'percent', 'ru')).toBe('91,7');
    expect(copied(partsIn([1, 0, 0], 'srgb', 'lab'), 'lab', 'hex')).toMatch(
      /^54\.29 80\.8\d 69\.\d\d$/,
    );
    // Grey has no colour, and no minus before its nothing.
    expect(copied(partsIn([0.5, 0.5, 0.5], 'srgb', 'lab'), 'lab', 'decimal')).toMatch(
      /^53\.\d\d 0\.00 0\.00$/,
    );
    expect(partsIn([0.2, 0.4, 0.6], 'p3', 'native')).toEqual([0.2, 0.4, 0.6]);
  });
  it('come from an odd number of pixels that fills the lens', () => {
    for (const zoom of ZOOMS) {
      expect(sideOf(zoom) % 2).toBe(1);
      expect(sideOf(zoom) * zoom).toBeGreaterThanOrEqual(LENS);
    }
  });
});

describe('the meter', () => {
  it('reads around the pointer, and less often while it rests', async () => {
    const { session, read, move } = open();
    await session.sample(1000);
    expect(session.reading.state()).toMatchObject({ at: { x: 100, y: 50 } });
    expect(session.parts?.map((part) => Math.round(part * 255))).toEqual([100, 50, 7]);
    await session.sample(1050);
    expect(read).toHaveBeenCalledTimes(1);
    await session.sample(1300);
    expect(read).toHaveBeenCalledTimes(2);
    move(30, 40);
    await session.sample(1310);
    expect(session.reading.state()?.at).toEqual({ x: 30, y: 40 });
    session.set({ live: false });
    await session.sample(1400);
    await session.sample(9000);
    expect(read).toHaveBeenCalledTimes(4);
  });
  it('is held at a place, along one axis or both, and moved there by keys', async () => {
    const { session, move } = open();
    expect(session.nudge(1, 0)).toBe(false);
    session.lock('x');
    move(10, 20);
    expect(session.place).toEqual({ x: 100, y: 20 });
    session.lock('both');
    move(0, 0);
    expect(session.place).toEqual({ x: 100, y: 20 });
    expect(session.nudge(1, -30)).toBe(true);
    expect(session.place).toEqual({ x: 101, y: 0 });
    session.lock('both');
    expect(session.place).toEqual({ x: 0, y: 0 });
  });
  it('does not read what it may not see, and takes a colour that the system gives', async () => {
    const { session, read, copy } = open({ access: 'ask', space: 'p3' });
    await session.sample();
    expect(read).not.toHaveBeenCalled();
    await session.pick();
    session.set({ space: 'srgb', form: 'hex' });
    session.copyText();
    expect(copy).toHaveBeenCalledWith('#FF8000');
  });
  it('keeps what was chosen, but not where it was held', () => {
    const store: { text: string | null } = { text: null };
    const { session, above } = open({}, store);
    session.set({ space: 'lab', aperture: 9, zoom: 4, above: false });
    session.lock('both');
    expect(above).toHaveBeenCalledWith(false);
    expect(open({}, store).session.view.state()).toMatchObject({
      space: 'lab',
      aperture: 9,
      zoom: 4,
      above: false,
      lockX: null,
    });
    store.text = '{"space":"cmyk","aperture":4,"zoom":"8"}';
    expect(open({}, store).session.view.state()).toMatchObject({
      space: 'native',
      aperture: 1,
      zoom: 8,
    });
  });
  it('stops looking when its window goes', async () => {
    vi.useFakeTimers();
    try {
      const { session, screen, read } = open();
      const stop = session.start();
      await vi.advanceTimersByTimeAsync(120);
      expect(read).toHaveBeenCalled();
      stop();
      const count = read.mock.calls.length;
      await vi.advanceTimersByTimeAsync(2000);
      expect(read).toHaveBeenCalledTimes(count);
      expect(screen.release).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
  it('has menus for all of it', () => {
    const { session } = open();
    const [view, color] = meterMenus(session);
    const names = (items: readonly unknown[] = []) =>
      items.flatMap((item) =>
        typeof item === 'object' && item !== null && 'label' in item ? [item.label] : [],
      );
    expect(names(view?.items)).toContain('Lock Position');
    expect(names(color?.items)).toContain('Copy Color as Image');
  });
});
