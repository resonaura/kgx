/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { WindowWish } from '@kgx/spaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DesktopShell } from '../../src/index.js';
import { FilesInHand } from '../../src/gestures/files.js';
import { createMockSystem, type MockSystem } from '../../src/mocks/index.js';

const SCREEN = {
  id: 'one',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 30, bottom: 80, left: 0, right: 0 },
  scale: 2,
};
const PATHS = ['/home/me/a.txt'];

let system: MockSystem;
let shell: DesktopShell;
let hand: FilesInHand;
const open = vi.fn();
const drop = vi.fn(() => Promise.resolve());

const step = (phase: Extract<WindowWish, { type: 'files' }>['phase'], x: number): void =>
  hand.take({ type: 'files', phase, paths: PATHS, to: { x, y: 0 } });

beforeEach(() => {
  open.mockClear();
  drop.mockClear();
  system = createMockSystem({ content: () => null, startMs: 0 });
  const empty = { count: 0 };
  const trash = {
    state: () => empty,
    subscribe: () => () => undefined,
    open: () => undefined,
    empty: () => Promise.resolve(),
    drop,
  };
  const takers = () => Promise.resolve(['notes']);
  const apps = { ...system.ports.apps, open, takers };
  shell = new DesktopShell({ ...system.ports, apps, trash }, [SCREEN]);
  // Three icons, ten points apart.
  shell.tiles.add((at) => (at && ['notes', 'clock', 'trash'][Math.floor(at.x / 10)]) || null);
  hand = new FilesInHand(shell);
});
afterEach(() => shell.tiles.over(null, () => false));

describe('files that a program drags over the shell', () => {
  it('mark only the icons of programs that open them, and go to the one they are let go on', async () => {
    step('move', 5);
    await Promise.resolve();
    step('move', 6);
    expect(shell.tiles.state()).toBe('notes');
    step('move', 15);
    expect(shell.tiles.state()).toBeNull();
    step('end', 5);
    expect(open).toHaveBeenCalledWith('notes', PATHS);
    expect(shell.tiles.state()).toBeNull();
  });

  it('go to the trash, and nowhere beside the icons', () => {
    step('end', 95);
    expect(drop).not.toHaveBeenCalled();
    step('end', 25);
    expect(drop).toHaveBeenCalledWith(PATHS);
    expect(open).not.toHaveBeenCalled();
  });

  it('are forgotten once they are over a window', async () => {
    step('move', 5);
    await Promise.resolve();
    step('move', 5);
    step('cancel', 5);
    expect(shell.tiles.state()).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });
});
