/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { runCommand, createDesktop, openWindow } from '@kgx/spaces';
import { KeyMap, KEYS, readKeys } from '../src/index.js';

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

  it('names only window commands that the model knows', () => {
    const own = new Set(
      'lock overview app-windows launchpad search emoji-picker new-window another-window switch-app switch-app-back close quit louder quieter mute brighter dimmer'.split(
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
      expect(command).toMatch(/^(space-|window-space-|back$|float$|focus:|move:|resize:)/);
    }
  });
});
