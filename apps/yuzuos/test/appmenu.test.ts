/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DBusConnection, Variant } from '@kgx/platform-desktop';
import type { BarMenu } from '@kgx/shell';
import type { ClientWindowState, CompositorState } from '@kgx/spaces';
import { fakeBus, type FakeBus } from '../../../packages/platform/desktop/test/dbus/daemon.js';
import { createApps } from '../src/apps/port.js';
import { IconThemes } from '../src/apps/theme.js';
import {
  dbusMenuToBarMenus,
  formatDbusShortcut,
  formatGtkAccel,
  gtkMenusToBarMenus,
  openAppMenu,
  openAppMenuRegistrar,
  parseDbusMenuNode,
  REGISTRAR_NAME,
  REGISTRAR_PATH,
  stripMnemonic,
} from '../src/services/appmenu/index.js';
import { plain } from '../src/services/bus.js';

let bus: FakeBus;
let client: DBusConnection;
const report = vi.fn();

beforeEach(async () => {
  bus = await fakeBus();
  bus.daemon = ({ member }) =>
    member === 'RequestName' ? { signature: 'u', body: [1] } : { signature: '', body: [] };
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  client = await DBusConnection.connect(socket, 1000);
});

afterEach(async () => {
  client.close();
  await bus.close();
  vi.clearAllMocks();
});

function makeCompositor(initial: readonly ClientWindowState[] = []) {
  let state: CompositorState = { socket: 'wayland-1', display: 1, windows: initial };
  const listeners = new Set<() => void>();
  return {
    state: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set: (windows: readonly ClientWindowState[]) => {
      state = { ...state, windows };
      for (const listener of listeners) listener();
    },
  };
}

const baseWindow = (overrides: Partial<ClientWindowState>): ClientWindowState => ({
  id: 1,
  kind: 'x11',
  x: 0,
  y: 0,
  width: 800,
  height: 600,
  focused: true,
  minimized: false,
  maximized: false,
  fullscreen: false,
  wantsFrame: false,
  ...overrides,
});

describe('D-Bus AppMenu protocol parsing', () => {
  it('strips mnemonics and formats dbusmenu & GTK accelerators', () => {
    expect(stripMnemonic('_File')).toBe('File');
    expect(stripMnemonic('Save __As…')).toBe('Save _As…');
    expect(formatDbusShortcut([['Control', 'Shift', 'n']])).toBe('⌃⇧N');
    expect(formatDbusShortcut([['Super', 'Return']])).toBe('⌘↩');
    expect(formatGtkAccel('<Primary><Shift>t')).toBe('⌃⇧T');
    expect(formatGtkAccel('<Alt>F4')).toBe('⌥F4');
  });

  it('converts dbusmenu trees with separators, toggles, submenus, and visibility filters', () => {
    const click = vi.fn();
    const root = parseDbusMenuNode([
      0,
      {},
      [
        [
          1,
          { label: '_File' },
          [
            [2, { type: 'separator' }, []],
            [3, { label: '_New Tab', shortcut: [['Control', 't']] }, []],
            [4, { label: 'Hidden Item', visible: false }, []],
            [5, { type: 'separator' }, []],
            [6, { type: 'separator' }, []],
            [7, { label: '_Wrap Lines', 'toggle-type': 'checkmark', 'toggle-state': 1 }, []],
            [8, { label: 'Disabled Action', enabled: false }, []],
            [9, { label: 'Recent' }, [[10, { label: 'notes.md' }, []]]],
            [11, { type: 'separator' }, []],
          ],
        ],
      ],
    ]);
    expect(root).not.toBeNull();
    const menus = dbusMenuToBarMenus(root!, click);
    expect(menus).toHaveLength(1);
    expect(menus[0]?.label).toBe('File');
    const items = menus[0]?.items ?? [];
    expect(items).toHaveLength(5);
    expect(items[0]).toMatchObject({ label: 'New Tab', shortcut: '⌃T', disabled: false });
    expect(items[1]).toBe('separator');
    expect(items[2]).toMatchObject({ label: 'Wrap Lines', checked: true });
    expect(items[3]).toMatchObject({ label: 'Disabled Action', disabled: true });
    expect(items[4]).toMatchObject({ label: 'Recent' });
    if (typeof items[0] === 'object' && 'onSelect' in items[0]) items[0].onSelect?.();
    expect(click).toHaveBeenCalledWith(3);
  });

  it('converts org.gtk.Menus and org.gtk.Actions into BarMenu[] with sections and state', () => {
    const activate = vi.fn();
    const model = new Map([
      ['0:0', [{ label: '_Edit', ':submenu': [1, 0] }]],
      ['1:0', [{ ':section': [1, 1] }, { ':section': [1, 2] }]],
      ['1:1', [{ label: '_Undo', action: 'win.undo', accel: '<Primary>z' }]],
      ['1:2', [{ label: '_Dark Mode', action: 'app.dark' }]],
    ]);
    const actions = new Map([
      ['win.undo', { enabled: false, hasState: false, state: undefined }],
      ['app.dark', { enabled: true, hasState: true, state: true }],
    ]);
    const menus = gtkMenusToBarMenus(model, actions, activate);
    expect(menus).toHaveLength(1);
    expect(menus[0]?.label).toBe('Edit');
    expect(menus[0]?.items).toHaveLength(3);
    expect(menus[0]?.items[0]).toMatchObject({ label: 'Undo', shortcut: '⌃Z', disabled: true });
    expect(menus[0]?.items[1]).toBe('separator');
    expect(menus[0]?.items[2]).toMatchObject({
      label: 'Dark Mode',
      checked: true,
      disabled: false,
    });
    const darkItem = menus[0]?.items[2];
    if (typeof darkItem === 'object' && 'onSelect' in darkItem) darkItem.onSelect?.();
    expect(activate).toHaveBeenCalledWith('app.dark', undefined);
  });
});

describe('com.canonical.AppMenu.Registrar', () => {
  it('registers, queries, unregisters, and cleans up windows when a client disconnects', async () => {
    const registrar = await openAppMenuRegistrar(client, report);
    await bus.call({
      path: REGISTRAR_PATH,
      interface: REGISTRAR_NAME,
      member: 'RegisterWindow',
      signature: 'uo',
      body: [0x2400001, '/MenuBar/1'],
    });
    expect(registrar.forWindow(0x2400001)).toEqual({
      service: ':1.1',
      path: '/MenuBar/1',
    });

    const { body: found } = await bus.call({
      path: REGISTRAR_PATH,
      interface: REGISTRAR_NAME,
      member: 'GetMenuForWindow',
      signature: 'u',
      body: [0x2400001],
    });
    expect((found ?? []).map(plain)).toEqual([':1.1', '/MenuBar/1']);

    const { body: listed } = await bus.call({
      path: REGISTRAR_PATH,
      interface: REGISTRAR_NAME,
      member: 'GetMenus',
      signature: '',
      body: [],
    });
    expect(plain(listed?.[0])).toEqual([[0x2400001, ':1.1', '/MenuBar/1']]);

    // Simulate client disconnecting from D-Bus.
    bus.signal({
      path: '/org/freedesktop/DBus',
      interface: 'org.freedesktop.DBus',
      member: 'NameOwnerChanged',
      signature: 'sss',
      body: [':1.1', ':1.1', ''],
    });
    await vi.waitFor(() => expect(registrar.forWindow(0x2400001)).toBeUndefined());

    registrar.stop();
  });
});

describe('openAppMenu live D-Bus sessions', () => {
  it('loads lazy dbusmenu trees for registered X11 windows and dispatches clicked events', async () => {
    const clicked: unknown[][] = [];
    let label = '_Reload';
    bus.daemon = ({ interface: iface, member, body }) => {
      if (member === 'RequestName') return { signature: 'u', body: [1] };
      if (iface === 'com.canonical.dbusmenu' && member === 'AboutToShow') {
        return { signature: 'b', body: [true] };
      }
      if (iface === 'com.canonical.dbusmenu' && member === 'GetLayout') {
        const parentId = Number(body?.[0] ?? 0);
        if (parentId === 0) {
          return {
            signature: 'u(ia{sv}av)',
            body: [
              1,
              [
                0,
                new Map(),
                [
                  new Variant('(ia{sv}av)', [
                    10,
                    new Map<string, Variant>([
                      ['label', new Variant('s', '_View')],
                      ['children-display', new Variant('s', 'submenu')],
                    ]),
                    [],
                  ]),
                ],
              ],
            ],
          };
        }
        return {
          signature: 'u(ia{sv}av)',
          body: [
            1,
            [
              10,
              new Map<string, Variant>([['label', new Variant('s', '_View')]]),
              [
                new Variant('(ia{sv}av)', [
                  11,
                  new Map<string, Variant>([
                    ['label', new Variant('s', label)],
                    ['shortcut', new Variant('aas', [['Control', 'r']])],
                  ]),
                  [],
                ]),
              ],
            ],
          ],
        };
      }
      if (iface === 'com.canonical.dbusmenu' && member === 'Event') {
        clicked.push((body ?? []).map(plain));
        return { signature: '', body: [] };
      }
      return { signature: '', body: [] };
    };

    const compositor = makeCompositor([baseWindow({ id: 5, x11WindowId: 4242, focused: true })]);
    const service = await openAppMenu({ bus: client, compositor, report });

    await bus.call({
      path: REGISTRAR_PATH,
      interface: REGISTRAR_NAME,
      member: 'RegisterWindow',
      signature: 'uo',
      body: [4242, '/com/canonical/menu/1'],
    });

    await vi.waitFor(() => {
      const menus = service.menus(5);
      expect(menus).toHaveLength(1);
      expect(menus[0]?.label).toBe('View');
      expect(menus[0]?.items[0]).toMatchObject({ label: 'Reload', shortcut: '⌃R' });
    });

    const first = service.menus(5)[0]?.items[0];
    if (typeof first === 'object' && 'onSelect' in first) first.onSelect?.();
    await vi.waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0]?.slice(0, 3)).toEqual([11, 'clicked', 0]);

    // Trigger live LayoutUpdated signal.
    label = '_Force Reload';
    bus.signal({
      sender: ':1.1',
      path: '/com/canonical/menu/1',
      interface: 'com.canonical.dbusmenu',
      member: 'LayoutUpdated',
      signature: 'ui',
      body: [2, 0],
    });
    await vi.waitFor(() => {
      expect(service.menus(5)[0]?.items[0]).toMatchObject({ label: 'Force Reload' });
    });

    service.stop();
  });

  it('loads org.gtk.Menus and org.gtk.Actions for GTK windows and activates actions', async () => {
    const activated: unknown[][] = [];
    bus.daemon = ({ interface: iface, member, body }) => {
      if (member === 'RequestName') return { signature: 'u', body: [1] };
      if (iface === 'org.gtk.Menus' && member === 'Start') {
        const groups = plain(body?.[0]) as number[];
        if (groups.includes(0)) {
          return {
            signature: 'a(uuaa{sv})',
            body: [
              [
                [
                  0,
                  0,
                  [
                    new Map<string, Variant>([
                      ['label', new Variant('s', '_File')],
                      [':submenu', new Variant('(uu)', [1, 0])],
                    ]),
                  ],
                ],
              ],
            ],
          };
        }
        return {
          signature: 'a(uuaa{sv})',
          body: [
            [
              [
                1,
                0,
                [
                  new Map<string, Variant>([
                    ['label', new Variant('s', '_Open')],
                    ['action', new Variant('s', 'app.open')],
                    ['accel', new Variant('s', '<Primary>o')],
                  ]),
                ],
              ],
            ],
          ],
        };
      }
      if (iface === 'org.gtk.Menus' && member === 'End') {
        return { signature: '', body: [] };
      }
      if (iface === 'org.gtk.Actions' && member === 'DescribeAll') {
        return {
          signature: 'a{s(bgav)}',
          body: [new Map([['open', [true, '', []]]])],
        };
      }
      if (iface === 'org.gtk.Actions' && member === 'Activate') {
        activated.push((body ?? []).map(plain));
        return { signature: '', body: [] };
      }
      return { signature: '', body: [] };
    };

    const compositor = makeCompositor([
      baseWindow({
        id: 9,
        kind: 'wayland',
        focused: true,
        appMenu: {
          kind: 'gtk',
          service: ':1.77',
          path: '/org/example/App/menus/menubar',
          appPath: '/org/example/App',
        },
      }),
    ]);
    const service = await openAppMenu({ bus: client, compositor, report });

    await vi.waitFor(() => {
      const menus = service.menus(9);
      expect(menus).toHaveLength(1);
      expect(menus[0]?.label).toBe('File');
      expect(menus[0]?.items[0]).toMatchObject({ label: 'Open', shortcut: '⌃O', disabled: false });
    });

    const openItem = service.menus(9)[0]?.items[0];
    if (typeof openItem === 'object' && 'onSelect' in openItem) openItem.onSelect?.();
    await vi.waitFor(() => expect(activated).toHaveLength(1));
    expect(activated[0]).toEqual(['open', [], {}]);

    service.stop();
  });

  it('wires D-Bus AppMenu fallback into createApps.menus(appId, windowId)', () => {
    const compositor = {
      ...makeCompositor([baseWindow({ id: 12, appId: 'org.mozilla.firefox', focused: true })]),
      close: vi.fn(),
    };
    let foreignMenus: readonly BarMenu[] = [
      { id: 'dbusmenu-1', label: 'History', items: [{ label: 'Back', onSelect: vi.fn() }] },
    ];
    const menuListeners = new Set<() => void>();
    const appMenu = {
      menus: (windowId: number) => (windowId === 12 ? foreignMenus : []),
      subscribe: (listener: () => void) => {
        menuListeners.add(listener);
        return () => void menuListeners.delete(listener);
      },
    };
    const apps = createApps({
      registry: {
        state: () => ({ programs: [], broken: [], strangers: [] }),
        subscribe: () => () => undefined,
        at: vi.fn(),
        trusts: vi.fn(),
        trust: vi.fn(),
        remove: vi.fn(),
      },
      appMenu,
      compositor,
      icons: { icon: vi.fn() },
      themes: new IconThemes({}),
      env: {},
      report,
    });

    const heard = vi.fn();
    apps.subscribe(heard);
    expect(apps.menus?.('org.mozilla.firefox', 12)).toEqual(foreignMenus);
    expect(apps.menus?.('org.mozilla.firefox', 99)).toEqual([]);

    foreignMenus = [{ id: 'dbusmenu-2', label: 'Bookmarks', items: [] }];
    for (const listener of menuListeners) listener();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(apps.menus?.('org.mozilla.firefox', 12)).toEqual(foreignMenus);
    apps.stop();
  });
});
