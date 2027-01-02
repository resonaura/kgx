/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { switchTo } from '@kgx/shell';
import { frontApp } from '@kgx/spaces';
import { readKeys, yieldToMenus } from './keys.js';
import type { DesktopShell } from './shell.js';
import { changeSource } from './sources.js';
import { DEFAULT_SHORTCUTS } from '../shortcuts/defaults.js';

const navigation = ['escape', 'enter', 'space', 'left', 'right', 'tab', 'shift-tab'];
// Normalize through `readKeys` so modifier ordering matches `KeyMap` and Rust `Keystroke::parse`
// (for example, `shift-super-tab` instead of `super-shift-tab`).
const keys = [
  ...new Set(
    ['', 'super-', 'alt-', 'ctrl-'].flatMap((prefix) =>
      navigation.map((key) => readKeys(prefix + key) ?? prefix + key),
    ),
  ),
];

const MANAGED_SHELL_ACTIONS = new Set(
  DEFAULT_SHORTCUTS.filter((d) => d.category !== 'screenshots').map((d) => d.id),
);

export function stepApp(shell: DesktopShell, by: 1 | -1): void {
  const { desktop, switching } = shell.state();
  const id = switchTo(
    desktop.apps.map((id) => ({ id })),
    switching,
    by,
  );
  if (id !== null)
    shell.set({ switching: id, search: false, emojiPicker: false, bar: null, view: 'desk' });
}

function bindShellDefaults(shell: DesktopShell): void {
  for (const id of MANAGED_SHELL_ACTIONS) {
    shell.shortcuts.bindHandler(id, () => {
      if (id === 'force-quit') {
        shell.set({ asking: 'force-quit', bar: null, search: false, emojiPicker: false });
        return;
      }
      if (id === 'clipboard-history') {
        shell.set({ asking: 'clipboard', bar: null, search: false, emojiPicker: false });
        return;
      }
      if (id === 'input-back' || id === 'input-next')
        return changeSource(shell.ports.input, id === 'input-back' ? 'back' : 'next');
      if (id === 'voiceover') return shell.ports.voiceover?.store.toggle();
      shell.command(id);
    });
  }
  shell.shortcuts.setAppActionHandler((appId, menuAction, focusedApp) => {
    const target = appId === '*' ? focusedApp : appId;
    if (!target) return;
    const menus =
      shell.ports.apps.menus?.(target, shell.state().desktop.focused ?? undefined) ?? [];
    const wanted = menuAction.trim().toLowerCase();
    const visit = (entries: readonly unknown[]): boolean => {
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const record = entry as {
          readonly label?: string;
          readonly disabled?: boolean;
          readonly onSelect?: () => void;
          readonly submenu?: readonly unknown[];
        };
        if (record.submenu && visit(record.submenu)) return true;
        if (
          typeof record.label === 'string' &&
          record.label.trim().toLowerCase() === wanted &&
          !record.disabled
        ) {
          record.onSelect?.();
          return true;
        }
      }
      return false;
    };
    for (const menu of menus) {
      if (visit(menu.items)) break;
    }
  });
}

const boundShells = new WeakSet<DesktopShell>();

/** Capture navigation and global shortcuts before forwarding keys to focused windows. */
export function listenKeys(shell: DesktopShell): () => void {
  if (!boundShells.has(shell)) {
    boundShells.add(shell);
    bindShellDefaults(shell);
  }
  const map = shell.keyMap;
  const switching = shell.state().switching !== null;
  const managed = shell.shortcuts.compositorKeys();
  const wanted = [...new Set([...managed, ...map.all, ...(switching ? keys : [])])];

  return shell.ports.windows.shortcuts(wanted, (event) => {
    if (event.type === 'released') return shell.release();
    const chord = readKeys(event.shortcut) ?? event.shortcut;
    if (shell.state().switching !== null && keys.includes(chord)) {
      const key = chord.split('-').at(-1);
      if (key === 'escape') {
        shell.set({ switching: null });
        const focused = shell.state().desktop.focused;
        if (focused !== null) shell.ports.windows.focus(focused);
        return;
      }
      if (key === 'enter' || key === 'space') return shell.release();
      return stepApp(shell, key === 'left' || chord.includes('shift-') ? -1 : 1);
    }
    const focusedApp = frontApp(shell.state().desktop);
    if (yieldToMenus(shell, focusedApp, chord)) return;
    if (shell.shortcuts.dispatch(chord, focusedApp ? { focusedApp } : {})) return;
    if (shell.shortcuts.state().inhibited) return;
    const command = map.command(chord);
    if (command !== undefined && !MANAGED_SHELL_ACTIONS.has(command)) {
      shell.command(command);
    }
  });
}
