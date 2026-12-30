/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { runCommand, createDesktop, openWindow } from '@kgx/spaces';
import { yieldToMenus } from '../src/core/keys.js';
import { DesktopShell } from '../src/core/shell.js';
import { KeyMap, KEYS, readKeys } from '../src/index.js';
import { createMemoryStore, createMockSystem } from '../src/mocks/system.js';

describe('the keys of the shell', () => {
  it('reads a name in any order and with other words for Super', () => {
    expect(readKeys('Super-Ctrl-F')).toBe('ctrl-super-f');
    expect(readKeys('cmd-tab')).toBe('super-tab');
    expect(readKeys('hyper-f')).toBeNull();
  });

  it('has no keys that mean two things', () => {
    const all = Object.values(KEYS).flatMap((names) => names.map(readKeys));
    expect(all).not.toContain(null);
    expect(new Set(all).size).toBe(all.length);
  });

  it('lets the person change and take away keys', () => {
    const keys = new KeyMap({ overview: ['super-e'], quit: [] });
    expect(keys.command('super-e')).toBe('overview');
    expect(keys.command('ctrl-up')).toBeUndefined();
    expect(keys.command('super-q')).toBeUndefined();
    expect(keys.label('overview')).toBe('⌘E');
    expect(keys.label('left')).toBe('⌃⌘←');
  });

  it('has the keys and the words of a keyboard with Ctrl', () => {
    const keys = new KeyMap({}, 'control');
    expect(keys.command('alt-f4')).toBe('close');
    expect(keys.command('super-w')).toBe('close');
    expect(keys.command('super-a')).toBe('launchpad');
    expect(keys.label('close')).toBe('Alt+F4');
    expect(keys.label('left')).toBe('Ctrl+Super+Left');
    expect(keys.command('super-left')).toBe('left');
    expect(keys.command('super-up')).toBe('fill');
    expect(keys.command('ctrl-alt-right')).toBe('right');
    const names = keys.all;
    expect(new Set(names).size).toBe(names.length);
  });

  it('leaves the second way to lock to a program that has these keys, and never the first', () => {
    const system = createMockSystem({ store: createMemoryStore(), content: () => null });
    const act = vi.fn();
    const items = ['⌘L', '⌃⌘Q'].map((shortcut) => ({ label: shortcut, shortcut, onSelect: act }));
    const menus = (app: string) => (app === 'meter' ? [{ id: 'view', label: 'View', items }] : []);
    const shell = new DesktopShell({ ...system.ports, apps: { ...system.ports.apps, menus } }, [
      {
        id: 'one',
        frame: { x: 0, y: 0, width: 1440, height: 900 },
        insets: { top: 30, bottom: 80, left: 0, right: 0 },
        scale: 1,
      },
    ]);
    expect(yieldToMenus(shell, 'meter', 'super-l')).toBe(true);
    expect(act).toHaveBeenCalledOnce();
    expect(yieldToMenus(shell, 'notes', 'super-l')).toBe(false);
    expect(yieldToMenus(shell, 'meter', 'ctrl-super-q')).toBe(false);
  });

  it('names only window commands that the model knows', () => {
    const own = new Set(
      'lock overview app-windows launchpad search emoji-picker new-window another-window switch-app switch-app-back close quit louder quieter louder-fine quieter-fine mute brighter dimmer brighter-fine dimmer-fine kbd-brighter kbd-dimmer kbd-brighter-fine kbd-dimmer-fine'.split(
        ' ',
      ),
    );
    const screen = {
      id: 'one',
      frame: { x: 0, y: 0, width: 1440, height: 900 },
      insets: { top: 30, bottom: 80, left: 0, right: 0 },
      scale: 1,
    };
    let state = openWindow(createDesktop([screen]), { id: 1, app: 'a', title: 'a' });
    state = openWindow(state, { id: 2, app: 'a', title: 'b' });
    const still = Object.keys(KEYS).filter(
      (command) => !own.has(command) && runCommand(state, command) === state,
    );
    // These have nothing to act on here: one desktop, no snapped window and no tiles.
    for (const command of still) {
      expect(command).toMatch(/^(media-|space-|window-space-|back$|float$|focus:|move:|resize:)/);
    }
  });
});
