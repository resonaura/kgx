/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { readPpm } from '../../src/services/screen/ppm.js';
import { openScreen, type Shot } from '../../src/services/screen/start.js';

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
function ppm(width: number, height: number, color: (x: number, y: number) => readonly number[]) {
  const head = encode(`P6\n${width} ${height}\n255\n`);
  const data = new Uint8Array(head.length + width * height * 3);
  data.set(head);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) data.set(color(x, y), head.length + (y * width + x) * 3);
  return data;
}
/** A screen of 300 by 200 pixels with one and a half of them for a point. */
const SCALE = 1.5;
const shot: Shot = (area) => {
  if (area === undefined) return Promise.resolve(ppm(300, 200, () => [0, 0, 0]));
  const [, x = 0, y = 0, w = 0, h = 0] = (/^(\d+),(\d+) (\d+)x(\d+)$/.exec(area) ?? []).map(Number);
  const [left, top] = [Math.round(x * SCALE), Math.round(y * SCALE)];
  return Promise.resolve(
    ppm(Math.round(w * SCALE), Math.round(h * SCALE), (at, row) => [left + at, top + row, 9]),
  );
};

describe('the screen of a Wayland desktop', () => {
  it('is read by its pixels, whatever a point is', async () => {
    const port = openScreen({ shot, pick: () => Promise.resolve(null), report: vi.fn() });
    await vi.waitFor(() => expect(port.state().access).toBe('open'));
    expect(port.state()).toMatchObject({ width: 300, height: 200, scale: SCALE });
    expect(port.pointer).toBeUndefined();
    const picture = await port.read({ x: 100, y: 50, width: 3, height: 3 });
    expect([...(picture?.pixels.slice(0, 4) ?? [])]).toEqual([100, 50, 9, 255]);
    expect([...(picture?.pixels.slice(-4) ?? [])]).toEqual([102, 52, 9, 255]);
    // Beyond the edge there is nothing.
    const corner = await port.read({ x: -1, y: -1, width: 3, height: 3 });
    expect([...(corner?.pixels.slice(0, 4) ?? [])]).toEqual([0, 0, 0, 0]);
    expect([...(corner?.pixels.slice(-4) ?? [])]).toEqual([1, 1, 9, 255]);
  });
  it('stays shut where the compositor keeps it, and says why', async () => {
    const report = vi.fn();
    const port = openScreen({
      shot: () => Promise.reject(new Error('no screencopy')),
      pick: () => Promise.resolve([1, 0, 0]),
      report,
    });
    await vi.waitFor(() => expect(report).toHaveBeenCalledOnce());
    expect(port.state().access).toBe('closed');
    expect(await port.pick?.()).toEqual([1, 0, 0]);
  });
  it('takes no picture that is broken', () => {
    expect(readPpm(encode('P6 # by hand\n1 1 255\nabc'))).toMatchObject({ width: 1, height: 1 });
    expect(() => readPpm(encode('P6\n2 2\n255\nabc'))).toThrow('not readable');
    expect(() => readPpm(encode('P3\n1 1\n255\n1 2 3'))).toThrow('not readable');
    expect(() => readPpm(new Uint8Array())).toThrow('not readable');
  });
});
