/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BarMenu } from '@kgx/shell';
import { DesktopShell } from '../../src/core/shell.js';
import { createMockSystem } from '../../src/mocks/system.js';

const SCREEN = {
  id: 'main',
  frame: { x: 0, y: 0, width: 1280, height: 800 },
  insets: { top: 30, bottom: 90, left: 0, right: 0 },
  scale: 1,
};

function given(items: BarMenu['items']) {
  const system = createMockSystem({
    content: () => null,
    startMs: 0,
    menus: () => [{ id: 'file', label: 'File', items }],
  });
  const shell = new DesktopShell(system.ports, [SCREEN], {});
  const stop = shell.start();
  shell.open('notes');
  vi.advanceTimersByTime(10);
  const windows = (): number =>
    Object.values(shell.state().desktop.windows).filter(({ app }) => app === 'notes').length;
  const run = (command: string): number => {
    shell.command(command);
    vi.advanceTimersByTime(10);
    return windows();
  };
  return { run, stop };
}

describe('something new', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('is what the program in front makes', () => {
    const note = vi.fn();
    const { run, stop } = given([{ label: 'New Note', shortcut: '⌘N', onSelect: note }]);
    expect(run('new-window')).toBe(1);
    expect(note).toHaveBeenCalledOnce();
    expect(run('another-window')).toBe(2);
    expect(note).toHaveBeenCalledOnce();
    stop();
  });

  it('is a window where the program makes nothing now', () => {
    const { run, stop } = given([
      { label: 'New Window', shortcut: '⌘N' },
      { label: 'New Note', shortcut: '⌘N', disabled: true, onSelect: vi.fn() },
    ]);
    expect(run('new-window')).toBe(2);
    stop();
  });
});
