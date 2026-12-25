/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DesktopShell } from '../src/index.js';
import { createMockSystem } from '../src/mocks/index.js';

const SCREEN = {
  id: 'main',
  frame: { x: 0, y: 0, width: 1280, height: 800 },
  insets: { top: 30, bottom: 90, left: 0, right: 0 },
  scale: 1,
};
let shell: DesktopShell;
let stop: () => void;
let id: number;

beforeEach(() => {
  vi.useFakeTimers();
  const system = createMockSystem({ content: () => null, startMs: 0 });
  shell = new DesktopShell(system.ports, [SCREEN]);
  stop = shell.start();
  shell.open('notes');
  vi.advanceTimersByTime(1);
  id = shell.state().desktop.focused ?? -1;
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

const from = { x: 600, y: 200 };
const move = (phase: 'start' | 'move' | 'end', x: number, y: number): void =>
  shell.drag(id, { phase, from, to: { x, y }, alt: false, free: false });
const place = () => shell.state().desktop.windows[id]?.rect.x ?? 0;

describe('the calm state', () => {
  it('stays the same while a window only moves, and is right after it', () => {
    move('start', 603, 200);
    move('move', 610, 200);
    const calm = shell.calm();
    const at = place();
    for (let step = 1; step <= 20; step += 1) move('move', 610 + step, 200 + step);
    expect(place()).toBe(at + 20);
    expect(shell.calm()).toBe(calm);
    move('end', 630, 220);
    expect(shell.calm()).toBe(shell.state());
  });

  it('stays the same while a window is resized', () => {
    const resize = (phase: 'start' | 'move' | 'end', dx: number): void =>
      shell.resize(id, { phase, edge: 'e', dx, dy: 0, alt: false, free: true });
    resize('start', 0);
    resize('move', 5);
    const calm = shell.calm();
    resize('move', 40);
    expect(shell.calm()).toBe(calm);
    resize('end', 40);
    expect(shell.calm()).toBe(shell.state());
  });

  it('follows what the window will fill, and everything else', () => {
    move('start', 603, 200);
    move('move', 610, 200);
    const calm = shell.calm();
    move('move', 0, 300);
    expect(shell.state().held?.preview).not.toBeNull();
    expect(shell.calm()).toBe(shell.state());
    move('move', 610, 210);
    expect(shell.calm()).not.toBe(calm);
    shell.wish({ dark: true });
    expect(shell.calm().wishes.dark).toBe(true);
  });
});
