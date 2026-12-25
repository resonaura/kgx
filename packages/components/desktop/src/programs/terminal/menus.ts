/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import type { BarMenu } from '@kgx/shell';
import { detectKeyStyle, type KeyStyle, type MenuEntry } from '@kgx/ui';
import type { TerminalSession, TerminalWindow } from './session.js';

/**
 * Control belongs to the programs in a terminal, so where Control is the main key the window
 * takes it only together with Shift.
 */
const signs = (letter: string, style: KeyStyle): string =>
  style === 'command' ? `⌘${letter}` : `⇧⌘${letter}`;

export interface TerminalActions {
  readonly newWindow?: () => void;
}

const paste = (window: TerminalWindow): void => window.view?.console()?.run('paste');

/** The keys of the window. Tells whether it was one. */
export function windowKey(
  event: HostKeyEvent,
  style: KeyStyle,
  window: TerminalWindow,
  { newWindow }: TerminalActions,
): boolean {
  const { ctrlKey = false, altKey = false, shiftKey = false, metaKey = false } = event;
  const key = event.key.toLowerCase();
  const { session } = window;
  const command = style === 'command';
  if (ctrlKey && !metaKey && !altKey) {
    if (key === 'tab') return (window.step(shiftKey ? -1 : 1), true);
    if (key === 'pageup' || key === 'pagedown') {
      const by = key === 'pageup' ? -1 : 1;
      if (shiftKey) window.move(window.state.state().active, by);
      else window.step(by);
      return true;
    }
  }
  const main = command ? metaKey && !ctrlKey && !altKey : ctrlKey && !metaKey && !altKey;
  const chosen = command ? metaKey : altKey && !ctrlKey && !metaKey;
  if (chosen && !shiftKey && /^[1-9]$/.test(key)) {
    const { tabs } = window.state.state();
    const tab = key === '9' ? tabs.at(-1) : tabs[Number(key) - 1];
    if (!tab || tabs.length < 2) return command;
    window.choose(tab.id);
    return true;
  }
  if (!main) return false;
  if (key === '+' || key === '=') return (session.zoom(1), true);
  if (key === '-' || (key === '_' && command)) return (session.zoom(-1), true);
  if (key === '0') return (session.zoom(0), true);
  if (key === ',') return (window.view?.show('settings'), true);
  if (command && shiftKey && (key === '[' || key === '{')) return (window.step(-1), true);
  if (command && shiftKey && (key === ']' || key === '}')) return (window.step(1), true);
  if (shiftKey === command) return false;
  if (key === 't') void window.addBeside();
  else if (key === 'w') window.view?.close();
  else if (key === 'n' && newWindow) newWindow();
  else return false;
  return true;
}

/** The menu of the right button. */
export function screenMenu(window: TerminalWindow, style: KeyStyle): readonly MenuEntry[] {
  const { active } = window;
  const run = (command: 'copy' | 'clear' | 'select-all') => () =>
    window.view?.console()?.run(command);
  return [
    {
      label: 'Copy',
      shortcut: signs('C', style),
      disabled: active === undefined || active.screen.chosen() === '',
      onSelect: run('copy'),
    },
    { label: 'Paste', shortcut: signs('V', style), onSelect: () => paste(window) },
    { label: 'Select All', shortcut: signs('A', style), onSelect: run('select-all') },
    'separator',
    { label: 'Find…', shortcut: signs('F', style), onSelect: () => window.view?.show('search') },
    { label: 'Clear', shortcut: signs('K', style), onSelect: run('clear') },
    'separator',
    { label: 'New Tab', shortcut: signs('T', style), onSelect: () => void window.addBeside() },
    { label: 'Terminal Settings…', shortcut: '⌘,', onSelect: () => window.view?.show('settings') },
  ];
}

/** The menus of the terminal in the bar. They speak to the window that was used last. */
export function terminalMenus(
  session: TerminalSession,
  actions: TerminalActions,
  style: KeyStyle = detectKeyStyle(),
): readonly BarMenu[] {
  const window = session.front;
  const item = (
    label: string,
    act: (window: TerminalWindow) => void,
    shortcut?: string,
  ): MenuEntry => ({
    label,
    ...(shortcut === undefined ? {} : { shortcut }),
    disabled: window === null,
    onSelect: () => window && act(window),
  });
  const { newWindow } = actions;
  return [
    {
      id: 'shell',
      label: 'Shell',
      items: [
        ...(newWindow
          ? [{ label: 'New Window', shortcut: signs('N', style), onSelect: newWindow }]
          : []),
        item('New Tab', (one) => void one.addBeside(), signs('T', style)),
        'separator',
        item('Interrupt', ({ active }) => active?.screen.type('\x03')),
        item('End of Input', ({ active }) => active?.screen.type('\x04')),
        'separator',
        item('Close Tab', (one) => one.view?.close(), signs('W', style)),
        'separator',
        item('Terminal Settings…', (one) => one.view?.show('settings'), '⌘,'),
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        item('Copy', (one) => one.view?.console()?.run('copy'), signs('C', style)),
        item('Paste', paste, signs('V', style)),
        item('Select All', (one) => one.view?.console()?.run('select-all'), signs('A', style)),
        'separator',
        item('Find…', (one) => one.view?.show('search'), signs('F', style)),
        item('Clear', (one) => one.view?.console()?.run('clear'), signs('K', style)),
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        item('Bigger', () => session.zoom(1), '⌘+'),
        item('Smaller', () => session.zoom(-1), '⌘-'),
        item('Normal Size', () => session.zoom(0), '⌘0'),
        'separator',
        item('Next Tab', (one) => one.step(1)),
        item('Previous Tab', (one) => one.step(-1)),
      ],
    },
  ];
}
