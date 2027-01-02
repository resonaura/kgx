/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import type { ShortcutEvent } from '@kgx/spaces';
import { DesktopShell } from '../src/core/shell.js';
import { createMemoryStore, createMockSystem } from '../src/mocks/system.js';

function createHarness() {
  let registered: readonly string[] = [];
  let listener: ((event: ShortcutEvent) => void) | undefined;
  const system = createMockSystem({
    store: createMemoryStore(),
    content: () => null,
  });
  const origShortcuts = system.ports.windows.shortcuts.bind(system.ports.windows);
  const ports = {
    ...system.ports,
    windows: {
      ...system.ports.windows,
      shortcuts: (keys: readonly string[], fn: (event: ShortcutEvent) => void) => {
        registered = keys;
        listener = fn;
        return origShortcuts(keys, fn);
      },
    },
  };
  const shell = new DesktopShell(ports, [
    {
      id: 'main',
      frame: { x: 0, y: 0, width: 1280, height: 800 },
      insets: { top: 28, bottom: 0, left: 0, right: 0 },
      scale: 1,
    },
  ]);
  const stop = shell.start();
  system.ports.apps.launch('files');
  system.ports.apps.launch('notes');
  system.ports.apps.launch('editor');
  const send = (shortcut: string) => listener?.({ type: 'pressed', shortcut });
  const release = () => listener?.({ type: 'released' });
  return { shell, send, release, keys: () => registered, stop };
}

describe('Command+Tab switcher shortcut capture', () => {
  it('normalizes shift-super-tab, steps forward/backward, cancels on Escape, and commits on release', () => {
    const { shell, send, release, keys, stop } = createHarness();
    const openSpy = vi.spyOn(shell, 'open');
    try {
      expect(shell.state().desktop.apps.length).toBeGreaterThanOrEqual(3);
      const [first, second, third] = shell.state().desktop.apps;

      // Open switcher with Super+Tab -> selects previous app (index 1).
      send('super-tab');
      expect(shell.state().switching).toBe(second);

      // Verify normalized modifier order (shift-super-tab, never super-shift-tab).
      expect(keys()).toContain('shift-super-tab');
      expect(keys()).not.toContain('super-shift-tab');
      expect(keys()).toContain('super-left');
      expect(keys()).toContain('super-right');
      expect(keys()).toContain('super-escape');

      // Step forward with Super+Right -> index 2.
      send('super-right');
      expect(shell.state().switching).toBe(third);

      // Step backward with canonical shift-super-tab -> index 1.
      send('shift-super-tab');
      expect(shell.state().switching).toBe(second);

      // Step backward with non-canonical super-shift-tab -> index 0.
      send('super-shift-tab');
      expect(shell.state().switching).toBe(first);

      // Escape cancels without activating.
      send('super-escape');
      expect(shell.state().switching).toBeNull();
      expect(openSpy).not.toHaveBeenCalled();

      // Open again and commit on modifier release.
      send('super-tab');
      expect(shell.state().switching).toBe(second);
      release();
      expect(shell.state().switching).toBeNull();
      expect(openSpy).toHaveBeenCalledWith(second);
    } finally {
      stop();
    }
  });

  it('switches with Alt+Tab and Alt+Shift+Tab in non-Mac control keyboard mode', () => {
    const { shell, send, release, keys, stop } = createHarness();
    const openSpy = vi.spyOn(shell, 'open');
    try {
      shell.wish({ keyboard: 'control' });
      const [first, second, third] = shell.state().desktop.apps;

      expect(keys()).toContain('alt-tab');
      expect(keys()).toContain('alt-shift-tab');
      expect(keys()).not.toContain('ctrl-left');
      expect(keys()).not.toContain('ctrl-right');

      send('alt-tab');
      expect(shell.state().switching).toBe(second);
      send('alt-tab');
      expect(shell.state().switching).toBe(third);
      send('alt-shift-tab');
      expect(shell.state().switching).toBe(second);
      send('alt-shift-tab');
      expect(shell.state().switching).toBe(first);

      send('alt-tab');
      expect(shell.state().switching).toBe(second);
      release();
      expect(shell.state().switching).toBeNull();
      expect(openSpy).toHaveBeenCalledWith(second);
    } finally {
      stop();
    }
  });
});
