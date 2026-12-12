/* SPDX-License-Identifier: Apache-2.0. */
import type { MenuItemConstructorOptions } from 'electron';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { electronShell, type ElectronShellApis } from '../../src/electron/shell.js';
import type { SystemMenuEntry } from '../../src/linux/menubar.js';
import { dbusShortcut, roleShortcut } from '../../src/linux/shortcut.js';

const linux = { os: 'linux', engine: 'electron', version: '6.8' } as const;

interface FakeItem {
  type: string;
  label: string;
  enabled: boolean;
  visible: boolean;
  role?: string;
  accelerator: string | null;
  submenu: { items: FakeItem[] } | null;
  click(event: unknown, window: unknown, contents: unknown): void;
}

// Builds items the way Electron's Menu does, keeping what the adapter reads.
function fakeMenu(clicks: unknown[][]) {
  const item = (options: MenuItemConstructorOptions): FakeItem => ({
    type: options.type ?? (options.submenu ? 'submenu' : 'normal'),
    label:
      options.label ?? (options.role ? options.role[0]?.toUpperCase() + options.role.slice(1) : ''),
    enabled: options.enabled !== false,
    visible: options.visible !== false,
    role: options.role,
    accelerator: typeof options.accelerator === 'string' ? options.accelerator : null,
    submenu: Array.isArray(options.submenu) ? { items: options.submenu.map(item) } : null,
    click(event, window, contents) {
      clicks.push([options.role ?? options.label, window, contents]);
      options.click?.(undefined as never, undefined, undefined as never);
    },
  });
  const apis = {
    Menu: {
      buildFromTemplate: (template: MenuItemConstructorOptions[]) => ({
        items: template.map(item),
      }),
      setApplicationMenu: () => {},
    },
  };
  // Only what the adapter calls of Electron's Menu.
  const typed: ElectronShellApis = apis as never;
  return typed;
}

function fakeBar() {
  const sets: (readonly SystemMenuEntry[])[] = [];
  let activate: (id: string) => void = () => {};
  const open = vi.fn(async (options: { activate: (id: string) => void }) => {
    activate = options.activate;
    return {
      shown: true,
      set: (entries: readonly SystemMenuEntry[]) => sets.push(entries),
      close: vi.fn(async () => {}),
    };
  });
  return { sets, open, choose: (id: string) => activate(id) };
}

const MENU = [
  {
    type: 'submenu',
    label: 'File',
    items: [
      { id: 'new', label: 'New', accelerator: 'CmdOrCtrl+Shift+N' },
      { type: 'separator' },
      { type: 'role', role: 'quit' },
    ],
  },
  { type: 'submenu', label: 'Edit', enabled: false, items: [{ type: 'role', role: 'copy' }] },
];

afterEach(() => vi.restoreAllMocks());

describe('Electron menu in Linux global menu bars', () => {
  it('serves the menu Electron built, items and roles running as Electron runs them', async () => {
    const clicks: unknown[][] = [];
    const bar = fakeBar();
    const window = { webContents: { id: 1 } };
    const shell = electronShell(fakeMenu(clicks), linux, () => {}, {
      openSystemMenuBar: bar.open,
      window: window as never,
    });
    const chosen: string[] = [];
    shell.applicationMenu.onSelect((id) => chosen.push(id));
    await shell.applicationMenu.set(MENU);
    expect(bar.sets[0]).toEqual([
      {
        type: 'submenu',
        label: 'File',
        enabled: true,
        items: [
          {
            type: 'item',
            id: '1',
            label: 'New',
            enabled: true,
            shortcut: ['Control', 'Shift', 'n'],
          },
          { type: 'separator' },
          { type: 'item', id: '2', label: 'Quit', enabled: true, shortcut: ['Control', 'q'] },
        ],
      },
      {
        type: 'submenu',
        label: 'Edit',
        enabled: false,
        items: [
          { type: 'item', id: '3', label: 'Copy', enabled: true, shortcut: ['Control', 'c'] },
        ],
      },
    ]);
    bar.choose('1');
    bar.choose('2');
    expect(chosen).toEqual(['new']);
    expect(clicks).toEqual([
      ['New', window, window.webContents],
      ['quit', window, window.webContents],
    ]);
    await shell.applicationMenu.set([
      { type: 'submenu', label: 'Only', items: [{ id: 'only', label: 'Only' }] },
    ]);
    expect(bar.open).toHaveBeenCalledTimes(1);
    bar.choose('1');
    expect(chosen).toEqual(['new', 'only']);
  });

  it('keeps the window menu when no session bus answers, and says so once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const open = vi.fn(async () => {
      throw new Error('No D-Bus session bus address.');
    });
    const shell = electronShell(fakeMenu([]), linux, () => {}, { openSystemMenuBar: open });
    await shell.applicationMenu.set(MENU);
    await shell.applicationMenu.set(MENU);
    expect(open).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls).toEqual([
      ['KazumiGX: no global menu bar: No D-Bus session bus address.'],
    ]);
  });

  it('opens no global menu bar outside Linux', async () => {
    const bar = fakeBar();
    const shell = electronShell(fakeMenu([]), { ...linux, os: 'windows' }, () => {}, {
      openSystemMenuBar: bar.open,
    });
    await shell.applicationMenu.set(MENU);
    expect(bar.open).not.toHaveBeenCalled();
  });

  it('writes accelerators as DBusMenu shortcuts', () => {
    expect(dbusShortcut('CmdOrCtrl+Shift+N')).toEqual(['Control', 'Shift', 'n']);
    expect(dbusShortcut('Alt+F4')).toEqual(['Alt', 'F4']);
    expect(dbusShortcut('Super+PageDown')).toEqual(['Super', 'Page_Down']);
    expect(dbusShortcut('Ctrl+CmdOrCtrl+,')).toEqual(['Control', 'comma']);
    expect(dbusShortcut('CmdOrCtrl+Plus')).toEqual(['Control', 'plus']);
    expect(dbusShortcut('Hyper+K')).toBeUndefined();
    expect(dbusShortcut('CmdOrCtrl+F25')).toBeUndefined();
    expect(dbusShortcut('CmdOrCtrl+constructor')).toBeUndefined();
    expect(roleShortcut('selectAll')).toEqual(['Control', 'a']);
    expect(roleShortcut('toString')).toBeUndefined();
  });
});
