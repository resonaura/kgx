/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { runCommand, createDesktop, openWindow } from '@kgx/spaces';
import { WindowBridge } from '../src/core/bridge.js';
import { yieldToMenus } from '../src/core/keys.js';
import { DesktopShell } from '../src/core/shell.js';
import {
  createSystemMenus,
  DEFAULT_SHORTCUTS,
  KeyMap,
  KEYS,
  mergeWishesConfig,
  readKeys,
  splitWishesConfig,
  WISHES,
} from '../src/index.js';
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

  it('maps MacBook Mission Control, Launchpad, and Fn keys cleanly', () => {
    const keys = new KeyMap();
    expect(keys.command('xf86launcha')).toBe('overview');
    expect(keys.command('xf86launchb')).toBe('launchpad');
    expect(keys.command('xf86fn')).toBe('fn-press');
    expect(keys.command('xf86audioplay')).toBe('media-play');
    expect(keys.command('xf86audionext')).toBe('media-next');
    expect(keys.command('xf86audioprev')).toBe('media-prev');
  });

  it('names only window commands that the model knows', () => {
    const own = new Set(
      'lock overview app-windows launchpad search emoji-picker new-window another-window switch-app switch-app-back close quit louder quieter louder-fine quieter-fine mute brighter dimmer brighter-fine dimmer-fine kbd-brighter kbd-dimmer kbd-brighter-fine kbd-dimmer-fine fn-press'.split(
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

  it('includes MacBook hardware LaunchA/B/Search/ScreenSaver shortcuts in DEFAULT_SHORTCUTS', () => {
    const byId = new Map(DEFAULT_SHORTCUTS.map((d) => [d.id, d]));
    expect(byId.get('overview')?.alternateAccelerators).toContain('xf86launcha');
    expect(byId.get('launchpad')?.alternateAccelerators).toContain('xf86launchb');
    expect(byId.get('search')?.alternateAccelerators).toContain('xf86search');
    expect(byId.get('lock')?.alternateAccelerators).toContain('xf86screensaver');
  });

  it('switches input source or opens emoji picker on fn-press according to fnKeyAction wish', () => {
    const system = createMockSystem({ store: createMemoryStore(), content: () => null });
    const select = vi.fn();
    const sources = [
      { id: 'us', name: 'English', short: 'US', selected: true },
      { id: 'ru', name: 'Russian', short: 'RU', selected: false },
    ];
    const shell = new DesktopShell(
      {
        ...system.ports,
        input: { state: () => sources, subscribe: () => () => undefined, select },
      },
      [
        {
          id: 'one',
          frame: { x: 0, y: 0, width: 1440, height: 900 },
          insets: { top: 30, bottom: 80, left: 0, right: 0 },
          scale: 1,
        },
      ],
    );
    expect(shell.state().wishes.fnKeyAction).toBe('input-source');
    shell.command('fn-press');
    expect(select).toHaveBeenCalledWith('ru');

    shell.wish({ fnKeyAction: 'emoji' });
    shell.command('fn-press');
    expect(shell.state().emojiPicker).toBe(true);

    shell.wish({ fnKeyAction: 'none' });
    shell.set({ emojiPicker: false });
    select.mockClear();
    shell.command('fn-press');
    expect(select).not.toHaveBeenCalled();
    expect(shell.state().emojiPicker).toBe(false);

    const split = splitWishesConfig({ ...WISHES, fnKeyAction: 'emoji' });
    expect(mergeWishesConfig(split).fnKeyAction).toBe('emoji');
  });

  it('accepts client self-resize immediately after initial place() without clipping', () => {
    let now = 1000;
    const system = createMockSystem({ store: createMemoryStore(), content: () => null });
    const bridge = new WindowBridge(system.ports.windows, system.ports.apps, () => now);
    const screen = {
      id: 'main',
      frame: { x: 0, y: 0, width: 1280, height: 800 },
      insets: { top: 28, bottom: 72, left: 0, right: 0 },
      scale: 1,
    };
    const id = system.compositor.open({
      appId: 'notes',
      title: 'Dialog',
      width: 400,
      height: 220,
      wantsFrame: false,
    });
    const before = createDesktop([screen]);
    const opened = bridge.pull(before);
    const placed = opened.windows[id]!;
    bridge.push(before, opened);
    // 50ms later (< 700ms ANSWER_MS), the client self-resizes after hydrating content.
    now += 50;
    system.compositor.resize(id, 400, 360);
    const resized = bridge.pull(opened);
    expect(resized.windows[id]?.rect.width).toBe(400);
    expect(resized.windows[id]?.rect.height).toBe(360);
    // Preserves shell-placed origin instead of snapping back to pre-place coordinates.
    expect(resized.windows[id]?.rect.x).toBe(placed.rect.x);
    expect(resized.windows[id]?.rect.y).toBe(placed.rect.y);
  });

  it('routes SystemMenusPort present, select, and dismiss callbacks cleanly', () => {
    const menus = createSystemMenus();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    menus.present({
      id: 'm1',
      appId: 'com.kazumigx.yuzuos.files',
      ariaLabel: 'Files',
      point: { x: 40, y: 60 },
      items: [{ type: 'item', id: 'copy', label: 'Copy' }],
      onSelect,
      onClose,
    });
    expect(menus.state()?.id).toBe('m1');
    menus.select('m1', 'copy');
    expect(menus.state()).toBeNull();
    expect(onSelect).toHaveBeenCalledWith('copy');
    expect(onClose).not.toHaveBeenCalled();
  });
});
