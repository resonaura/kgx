/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { WindowWish } from '@kgx/spaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DesktopShell } from '../../src/index.js';
import { createMockSystem, type MockSystem } from '../../src/mocks/index.js';
import { followHolds } from '../../src/gestures/holds.js';

const SCREEN = {
  id: 'one',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 30, bottom: 80, left: 0, right: 0 },
  scale: 2,
};
type Hold = Extract<WindowWish, { type: 'hold' }>;

let stops: readonly (() => void)[];
let system: MockSystem;
let shell: DesktopShell;
let id: number;

const model = (window = id) => shell.state().desktop.windows[window];
const client = () => system.compositor.state().windows.find((one) => one.id === id);
const hold = (phase: Hold['phase'], x: number, y: number, more: Partial<Hold> = {}): void =>
  system.compositor.wish({
    type: 'hold',
    window: id,
    phase,
    edge: null,
    from: { x: 700, y: 200 },
    to: { x, y },
    alt: false,
    meta: true,
    ...more,
  });

beforeEach(() => {
  vi.useFakeTimers();
  system = createMockSystem({ content: () => null, startMs: 0 });
  shell = new DesktopShell(system.ports, [SCREEN]);
  const { wishes } = system.ports.windows;
  if (!wishes) throw new Error('The stand-in has no wishes.');
  stops = [shell.start(), followHolds(shell, wishes)];
  shell.open('notes');
  vi.advanceTimersByTime(1);
  id = shell.state().desktop.focused ?? 0;
});
afterEach(() => {
  for (const stop of stops) stop();
  vi.useRealTimers();
});

describe('windows of other programs in the hand', () => {
  it('follow the pointer and stay where they are let go of', () => {
    const start = model()?.rect;
    if (!start) throw new Error('no window');
    hold('start', 700, 200);
    hold('move', 730, 250);
    expect(model()?.rect).toMatchObject({ x: start.x + 30, y: start.y + 50 });
    hold('end', 730, 250);
    vi.advanceTimersByTime(2000);
    expect(model()?.rect).toMatchObject({ x: start.x + 30, y: start.y + 50 });
    expect(client()).toMatchObject({
      x: start.x + 30,
      y: start.y + 50 + (client()?.wantsFrame ? 44 : 0),
    });
  });

  it('are not thrown back by what the compositor tells late', () => {
    const start = model()?.rect;
    if (!start) throw new Error('no window');
    hold('start', 700, 200);
    hold('move', 800, 300);
    hold('end', 800, 300);
    vi.advanceTimersByTime(2000);
    system.compositor.change(id, { x: start.x + 10, y: start.y + 10 });
    expect(model()?.rect).toMatchObject({ x: start.x + 100, y: start.y + 100 });
  });

  it('go back when the hold is cancelled', () => {
    const start = model()?.rect;
    hold('start', 700, 200);
    hold('move', 900, 400);
    hold('cancel', 900, 400);
    expect(model()?.rect).toEqual(start);
    expect(shell.state().held).toBeNull();
  });

  it('fill a zone at the edge of the screen, as ours do', () => {
    hold('start', 700, 200, { meta: false });
    hold('move', 0, 400, { meta: false });
    expect(shell.state().held?.preview).not.toBeNull();
    hold('end', 0, 400, { meta: false });
    expect(model()?.zone).toBe('left');
  });

  it('are resized by their sides', () => {
    const start = model()?.rect;
    if (!start) throw new Error('no window');
    hold('start', 700, 200, { edge: 'se' });
    hold('move', 740, 230, { edge: 'se' });
    hold('end', 740, 230, { edge: 'se' });
    expect(model()?.rect).toEqual({ ...start, width: start.width + 40, height: start.height + 30 });
  });

  it('fill the screen and come back when their program asks', () => {
    const start = model()?.rect;
    system.compositor.wish({ type: 'fill', window: id, on: true });
    expect(model()?.zone).toBe('fill');
    system.compositor.wish({ type: 'fill', window: id, on: true });
    expect(model()?.zone).toBe('fill');
    system.compositor.wish({ type: 'fill', window: id, on: false });
    expect(model()?.rect).toEqual(start);
  });

  it('a hold that did not begin moves nothing', () => {
    const start = model()?.rect;
    hold('move', 900, 400);
    hold('end', 900, 400);
    expect(model()?.rect).toEqual(start);
  });
});
