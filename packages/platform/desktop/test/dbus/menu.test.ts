/* SPDX-License-Identifier: Apache-2.0. */
import { connect } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { DBusConnection } from '../../src/dbus/bus.js';
import type { Message } from '../../src/dbus/message.js';
import { SystemMenu, type SystemMenuEntry } from '../../src/dbus/menu.js';
import {
  APPMENU_REGISTRAR,
  openSystemMenuBar,
  processMenuWindowId,
} from '../../src/dbus/registrar.js';
import { Variant } from '../../src/dbus/wire.js';
import { fakeBus, type FakeBus } from './daemon.js';

let bus: FakeBus | undefined;
let client: DBusConnection | undefined;

afterEach(async () => {
  client?.close();
  await bus?.close();
  client = undefined;
  bus = undefined;
});

async function start(): Promise<[FakeBus, DBusConnection]> {
  bus = await fakeBus();
  const path = bus.path;
  const socket = await new Promise<ReturnType<typeof connect>>((resolve) => {
    const s = connect({ path }, () => resolve(s));
  });
  client = await DBusConnection.connect(socket, 1000);
  return [bus, client];
}

const MENU: readonly SystemMenuEntry[] = [
  {
    type: 'submenu',
    label: 'File',
    items: [
      { type: 'item', id: 'new', label: 'New_Window', shortcut: ['Control', 'Shift', 'n'] },
      { type: 'separator' },
      { type: 'item', id: 'off', label: 'Unavailable', enabled: false },
    ],
  },
  {
    type: 'submenu',
    label: 'Closed',
    enabled: false,
    items: [{ type: 'item', id: 'inner', label: 'Inner' }],
  },
];

const layout = (daemon: FakeBus, path: string, parent = 0, depth = -1) =>
  daemon.call({
    path,
    interface: 'com.canonical.dbusmenu',
    member: 'GetLayout',
    signature: 'iias',
    body: [parent, depth, []],
  });

const event = (daemon: FakeBus, path: string, id: number) =>
  daemon.call({
    path,
    interface: 'com.canonical.dbusmenu',
    member: 'Event',
    signature: 'isvu',
    body: [id, 'clicked', new Variant('s', ''), 0],
  });

describe('DBusMenu exporter', () => {
  it('lays out the menu as DBusMenu readers expect', async () => {
    const [daemon, connection] = await start();
    const menu = new SystemMenu(connection, '/menu', () => {});
    menu.set(MENU);
    const reply = await layout(daemon, '/menu');
    const v = (signature: string, value: unknown) => new Variant(signature, value);
    const node = (id: number, properties: [string, Variant][], children: unknown[] = []) =>
      v('(ia{sv}av)', [id, new Map(properties), children]);
    expect(reply.body).toEqual([
      menu.revision,
      [
        0,
        new Map([['children-display', v('s', 'submenu')]]),
        [
          node(
            1,
            [
              ['label', v('s', 'File')],
              ['children-display', v('s', 'submenu')],
            ],
            [
              node(2, [
                ['label', v('s', 'New__Window')],
                ['shortcut', v('aas', [['Control', 'Shift', 'n']])],
              ]),
              node(3, [['type', v('s', 'separator')]]),
              node(4, [
                ['label', v('s', 'Unavailable')],
                ['enabled', v('b', false)],
              ]),
            ],
          ),
          node(
            5,
            [
              ['label', v('s', 'Closed')],
              ['enabled', v('b', false)],
              ['children-display', v('s', 'submenu')],
            ],
            [node(6, [['label', v('s', 'Inner')]])],
          ),
        ],
      ],
    ]);
    const shallow = await layout(daemon, '/menu', 1, 0);
    expect(shallow.body?.[1]).toEqual([1, expect.any(Map), []]);
    const missing = await layout(daemon, '/menu', 99);
    expect(missing.errorName).toBe('org.freedesktop.DBus.Error.InvalidArgs');
  });

  it('reports clicks on enabled items only, and forgets items a new menu replaced', async () => {
    const [daemon, connection] = await start();
    const chosen: string[] = [];
    const menu = new SystemMenu(connection, '/menu', (id) => chosen.push(id));
    menu.set(MENU);
    await event(daemon, '/menu', 2);
    await event(daemon, '/menu', 4);
    await event(daemon, '/menu', 6);
    const before = menu.revision;
    menu.set([{ type: 'item', id: 'only', label: 'Only' }]);
    const stale = await event(daemon, '/menu', 2);
    expect(stale.errorName).toBe('org.freedesktop.DBus.Error.InvalidArgs');
    const updates = daemon.received.filter((message) => message.member === 'LayoutUpdated');
    expect(updates.map((message) => [message.kind, message.path, message.body])).toEqual([
      ['signal', '/menu', [before, 0]],
      ['signal', '/menu', [before + 1, 0]],
    ]);
    await event(daemon, '/menu', 7);
    const group = await daemon.call({
      path: '/menu',
      interface: 'com.canonical.dbusmenu',
      member: 'EventGroup',
      signature: 'a(isvu)',
      body: [
        [
          [7, 'clicked', new Variant('s', ''), 0],
          [2, 'clicked', new Variant('s', ''), 0],
        ],
      ],
    });
    expect(group.body).toEqual([[2]]);
    expect(chosen).toEqual(['new', 'only', 'only']);
    const version = await daemon.call({
      path: '/menu',
      interface: 'org.freedesktop.DBus.Properties',
      member: 'Get',
      signature: 'ss',
      body: ['com.canonical.dbusmenu', 'Version'],
    });
    expect(version.body).toEqual([new Variant('u', 3)]);
  });
});

describe('AppMenu registration', () => {
  const registrations = (daemon: FakeBus) =>
    daemon.received.filter((message: Message) => message.destination === APPMENU_REGISTRAR);

  it('registers with the registrar there is, and again with each new one', async () => {
    const [daemon, connection] = await start();
    daemon.daemon = (message) =>
      message.member === 'NameHasOwner'
        ? { signature: 'b', body: [true] }
        : { signature: '', body: [] };
    const window = processMenuWindowId(4242);
    expect(window).toBe((0xe000_0000 | 4242) >>> 0);
    const bar = await openSystemMenuBar({ window, bus: connection, activate: () => {} });
    expect(
      registrations(daemon).map((message) => [message.member, message.path, message.body]),
    ).toEqual([
      [
        'RegisterWindow',
        '/com/canonical/AppMenu/Registrar',
        [window, `/com/canonical/menu/${window.toString(16).toUpperCase()}`],
      ],
    ]);
    const changes: boolean[] = [];
    bar.onChange((shown) => changes.push(shown));
    const owner = (next: string) =>
      daemon.signal({
        sender: 'org.freedesktop.DBus',
        path: '/org/freedesktop/DBus',
        interface: 'org.freedesktop.DBus',
        member: 'NameOwnerChanged',
        signature: 'sss',
        body: [APPMENU_REGISTRAR, ':1.2', next],
      });
    owner('');
    await connection.call({
      destination: 'org.freedesktop.DBus',
      path: '/org/freedesktop/DBus',
      member: 'Ping',
    });
    expect(bar.shown).toBe(false);
    owner(':1.9');
    await connection.call({
      destination: 'org.freedesktop.DBus',
      path: '/org/freedesktop/DBus',
      member: 'Ping',
    });
    await connection.call({
      destination: 'org.freedesktop.DBus',
      path: '/org/freedesktop/DBus',
      member: 'Ping',
    });
    expect(registrations(daemon)).toHaveLength(2);
    expect(changes).toEqual([false, true]);
    await bar.close();
    expect(registrations(daemon).at(-1)?.member).toBe('UnregisterWindow');
    expect(bar.shown).toBe(false);
  });

  it('stays unshown with the reason when the registrar refuses the window', async () => {
    const [daemon, connection] = await start();
    daemon.daemon = (message) =>
      message.member === 'NameHasOwner'
        ? { signature: 'b', body: [true] }
        : message.member === 'RegisterWindow'
          ? { error: 'com.canonical.AppMenu.Registrar.WindowAlreadyRegistered' }
          : { signature: '', body: [] };
    const bar = await openSystemMenuBar({ bus: connection, activate: () => {} });
    expect(registrations(daemon)[0]?.body?.[0]).toBe(processMenuWindowId());
    expect(bar.shown).toBe(false);
    expect(bar.failure).toMatchObject({
      type: 'com.canonical.AppMenu.Registrar.WindowAlreadyRegistered',
    });
  });

  it('shows nothing where no registrar runs', async () => {
    const [daemon, connection] = await start();
    daemon.daemon = (message) =>
      message.member === 'NameHasOwner'
        ? { signature: 'b', body: [false] }
        : { signature: '', body: [] };
    const bar = await openSystemMenuBar({ window: 7, bus: connection, activate: () => {} });
    expect(bar.shown).toBe(false);
    expect(bar.failure).toBeUndefined();
    expect(registrations(daemon)).toHaveLength(0);
  });
});
