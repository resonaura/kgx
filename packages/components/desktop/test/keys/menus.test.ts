/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopShell } from '../../src/core/shell.js';
import { createMockSystem } from '../../src/mocks/system.js';

const SCREEN = {
  id: 'main',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 32, bottom: 74, left: 0, right: 0 },
  scale: 2,
};

describe('keys that the shell and a program both have', () => {
  let stop: (() => void) | undefined;
  afterEach(() => stop?.());

  const start = () => {
    const float = vi.fn();
    const quit = vi.fn();
    const system = createMockSystem({
      content: () => null,
      menus: (app) =>
        app === 'notes'
          ? [
              {
                id: 'view',
                label: 'View',
                items: [
                  'separator',
                  {
                    label: 'More',
                    submenu: [{ label: 'Float', shortcut: '⌥⌘F', onSelect: float }],
                  },
                  { label: 'Tile', shortcut: '⌥⌘T', disabled: true, onSelect: float },
                  { label: 'Quit', shortcut: '⌘W', onSelect: quit },
                ],
              },
            ]
          : undefined,
    });
    const shell = new DesktopShell(system.ports, [SCREEN]);
    stop = shell.start();
    return { system, shell, float, quit };
  };

  it('gives those that arrange windows to the menus of the program in front', () => {
    const { system, shell, float } = start();
    const command = vi.spyOn(shell, 'command');
    system.compositor.open({ appId: 'notes' });
    system.compositor.press('alt-super-f');
    expect(float).toHaveBeenCalledOnce();
    expect(command).not.toHaveBeenCalled();
    system.compositor.open({ appId: 'mail' });
    system.compositor.press('alt-super-f');
    expect(float).toHaveBeenCalledOnce();
  });

  it('keeps those of the system, and those that the program cannot use now', () => {
    const { system, shell, float, quit } = start();
    const window = system.compositor.open({ appId: 'notes' });
    system.compositor.press('alt-super-t');
    expect(float).not.toHaveBeenCalled();
    system.compositor.press('super-w');
    expect(quit).not.toHaveBeenCalled();
    expect(shell.state().desktop.windows[window]).toBeUndefined();
  });
});
