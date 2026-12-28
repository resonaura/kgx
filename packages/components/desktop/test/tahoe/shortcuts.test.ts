/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  acceleratorFromKeyEvent,
  attachGlobalShortcutManager,
  formatAccelerator,
  normalizeAccelerator,
  ShortcutCenter,
  ShortcutManager,
} from '../../src/shortcuts/index.js';
import { createMemoryStore } from '../../src/mocks/system.js';

describe('ShortcutManager & ShortcutCenter', () => {
  it('normalizes modifiers cleanly across Linux/macOS/Browser notations and formats glyphs', () => {
    expect(normalizeAccelerator('Shift+Cmd+4')).toBe('shift-super-4');
    expect(normalizeAccelerator('Super+Ctrl+Shift+3')).toBe('ctrl-shift-super-3');
    expect(normalizeAccelerator('Option+Meta+Esc')).toBe('alt-super-escape');
    expect(normalizeAccelerator('Shift+Cmd+4 Space')).toBe('shift-super-4 space');
    expect(formatAccelerator('shift-super-4', 'command')).toBe('⇧⌘4');
    expect(formatAccelerator('ctrl-super-escape', 'command')).toBe('⌃⌘⎋');
    expect(formatAccelerator('shift-super-4', 'control')).toBe('Shift+Super+4');

    // Physical key code resolves digits even when Shift transforms key to '#'/'$'/'%'.
    expect(
      acceleratorFromKeyEvent({
        key: '$',
        code: 'Digit4',
        ctrlKey: false,
        altKey: false,
        shiftKey: true,
        metaKey: true,
      }),
    ).toBe('shift-super-4');
  });

  it('dispatches key-down triggers and multi-step chord sequences (Shift+Cmd+4 -> Space)', () => {
    const manager = new ShortcutManager();
    const events: string[] = [];
    manager.bindHandler('capture-selection', () => events.push('selection'));
    manager.bindHandler('capture-window-chord', () => events.push('window-mode'));

    expect(manager.dispatch('shift-super-4', { nowMs: 1000 })).toBe(true);
    expect(manager.state().pendingChord).toBe('shift-super-4');
    expect(manager.dispatch('space', { nowMs: 1300 })).toBe(true);
    expect(events).toEqual(['selection', 'window-mode']);
    expect(manager.state().pendingChord).toBeNull();
  });

  it('honors Passthrough / Inhibit Mode while keeping emergency shortcuts active', () => {
    const manager = new ShortcutManager();
    const fired: string[] = [];
    manager.bindHandler('search', () => fired.push('search'));
    manager.bindHandler('lock', () => fired.push('lock'));
    manager.bindHandler('capture-stop-recording', () => fired.push('stop-recording'));

    const token = manager.inhibit('fullscreen-vm');
    expect(manager.state().inhibited).toBe(true);
    expect(manager.dispatch('super-space')).toBe(false);
    expect(manager.dispatch('ctrl-super-q')).toBe(true);
    expect(manager.dispatch('ctrl-super-escape')).toBe(true);
    expect(fired).toEqual(['lock', 'stop-recording']);

    // Full suspend (key recorder active) blocks even emergency shortcuts.
    const recorder = manager.inhibit('key-recorder', { allowEmergency: false });
    expect(manager.dispatch('ctrl-super-q')).toBe(false);
    recorder.release();
    token.release();
    expect(manager.state().inhibited).toBe(false);
    expect(manager.dispatch('super-space')).toBe(true);
    expect(fired).toEqual(['lock', 'stop-recording', 'search']);
  });

  it('detects duplicate conflicts across enabled shortcuts and clears them when disabled or remapped', () => {
    const manager = new ShortcutManager();
    expect(manager.state().conflicts.size).toBe(0);

    manager.setAccelerator('overview', 'super-space');
    const conflicts = manager.state().conflicts;
    expect(conflicts.has('overview')).toBe(true);
    expect(conflicts.has('search')).toBe(true);
    expect(conflicts.get('overview')?.ids).toContain('search');

    manager.setEnabled('overview', false);
    expect(manager.state().conflicts.size).toBe(0);

    manager.restoreDefaults();
    expect(manager.state().conflicts.size).toBe(0);
    expect(manager.state().items.find((i) => i.id === 'overview')?.accelerator).toBe('ctrl-up');
  });

  it('persists overrides and custom App Shortcuts to JSON and supports hot-reload', () => {
    const store = createMemoryStore();
    const manager = new ShortcutManager({ store });
    manager.setAccelerator('search', 'alt-space');
    const rule = manager.addAppShortcut({
      appId: 'notes',
      menuAction: 'Export PDF',
      accelerator: 'shift-super-e',
    });
    expect(rule).not.toBeNull();

    const reloaded = new ShortcutManager({ store });
    const appCalls: string[] = [];
    reloaded.setAppActionHandler((appId, action) => appCalls.push(`${appId}:${action}`));
    expect(reloaded.state().items.find((i) => i.id === 'search')?.accelerator).toBe('alt-space');
    expect(reloaded.dispatch('shift-super-e', { focusedApp: 'clock' })).toBe(false);
    expect(reloaded.dispatch('shift-super-e', { focusedApp: 'notes' })).toBe(true);
    expect(appCalls).toEqual(['notes:Export PDF']);

    // Hot-reload external JSON edit
    reloaded.reloadJson(
      JSON.stringify({
        version: 1,
        overrides: { launchpad: { enabled: true, accelerator: 'shift-super-l' } },
        appShortcuts: [],
      }),
    );
    expect(reloaded.state().items.find((i) => i.id === 'launchpad')?.accelerator).toBe(
      'shift-super-l',
    );
  });

  it('exposes ShortcutCenter.register SDK API respecting user remapping and cleanup', () => {
    const manager = new ShortcutManager();
    const detach = attachGlobalShortcutManager(manager);
    const hit = vi.fn();
    const unregister = ShortcutCenter.register('clock', 'quick-timer', 'alt-super-t', hit, {
      label: 'Quick Timer',
    });
    try {
      const id = 'app:clock:quick-timer';
      expect(manager.state().items.some((i) => i.id === id && i.label === 'Quick Timer')).toBe(
        true,
      );
      // Remap user override
      manager.setAccelerator(id, 'ctrl-alt-t');
      expect(manager.dispatch('ctrl-alt-t')).toBe(true);
      expect(hit).toHaveBeenCalledTimes(1);
    } finally {
      unregister();
      detach();
    }
  });
});
