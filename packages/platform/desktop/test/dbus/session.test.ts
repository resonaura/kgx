/* SPDX-License-Identifier: Apache-2.0. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { DBusConnection } from '../../src/dbus/bus.js';
import type { SystemMenuEntry } from '../../src/dbus/menu.js';
import {
  APPMENU_REGISTRAR,
  openSystemMenuBar,
  processMenuWindowId,
} from '../../src/dbus/registrar.js';

// On a real session bus, with GLib's gdbus as an independent client. CI runs it under
// `dbus-run-session` with KGX_DBUS_TEST=1; elsewhere it is skipped.

const live = process.platform === 'linux' && process.env.KGX_DBUS_TEST === '1';
const run = promisify(execFile);

async function gdbus(...args: string[]): Promise<string> {
  const { stdout } = await run('gdbus', args, { timeout: 10_000 });
  return stdout;
}

async function until(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Timed out.');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function registrar(log: unknown[][]): Promise<DBusConnection> {
  const bus = await DBusConnection.session();
  const record = (kind: string, args: readonly unknown[], sender: string): unknown[] => {
    log.push([kind, ...args, sender]);
    return [];
  };
  bus.export('/com/canonical/AppMenu/Registrar', {
    name: APPMENU_REGISTRAR,
    methods: {
      RegisterWindow: {
        in: 'uo',
        out: '',
        call: (args, sender) => record('register', args, sender),
      },
      UnregisterWindow: {
        in: 'u',
        out: '',
        call: (args, sender) => record('unregister', args, sender),
      },
    },
  });
  if (!(await bus.requestName(APPMENU_REGISTRAR))) throw new Error('Registrar name taken.');
  return bus;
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
];

describe.skipIf(!live)('application menu on a real session bus', () => {
  it('serves the menu to gdbus and follows registrars as they come and go', async () => {
    const first: unknown[][] = [];
    const firstRegistrar = await registrar(first);
    const chosen: string[] = [];
    const window = processMenuWindowId();
    const bar = await openSystemMenuBar({ window, activate: (id) => chosen.push(id) });
    try {
      bar.set(MENU);
      expect(bar.shown).toBe(true);
      const [kind, id, path, sender] = first[0] ?? [];
      expect([kind, id]).toEqual(['register', window]);
      const target = ['--session', '--dest', String(sender), '--object-path', String(path)];

      const layout = await gdbus(
        'call',
        ...target,
        '--method',
        'com.canonical.dbusmenu.GetLayout',
        '--',
        '0',
        '-1',
        '[]',
      );
      for (const piece of [
        "'children-display': <'submenu'>",
        "'label': <'File'>",
        "'label': <'New__Window'>",
        "'shortcut': <[['Control', 'Shift', 'n']]>",
        "'type': <'separator'>",
        "'enabled': <false>",
      ]) {
        expect(layout).toContain(piece);
      }
      await gdbus(
        'call',
        ...target,
        '--method',
        'com.canonical.dbusmenu.Event',
        '--',
        '2',
        'clicked',
        '<"">',
        '0',
      );
      await gdbus(
        'call',
        ...target,
        '--method',
        'com.canonical.dbusmenu.Event',
        '--',
        '4',
        'clicked',
        '<"">',
        '0',
      );
      expect(chosen).toEqual(['new']);
      const version = await gdbus(
        'call',
        ...target,
        '--method',
        'org.freedesktop.DBus.Properties.Get',
        '--',
        'com.canonical.dbusmenu',
        'Version',
      );
      expect(version).toContain('<uint32 3>');
      const introspection = await gdbus('introspect', ...target);
      expect(introspection).toContain('interface com.canonical.dbusmenu');

      firstRegistrar.close();
      await until(() => !bar.shown);
      const second: unknown[][] = [];
      const secondRegistrar = await registrar(second);
      await until(() => bar.shown);
      expect(second[0]?.slice(0, 3)).toEqual(['register', window, path]);
      await bar.close();
      expect(second.at(-1)?.slice(0, 2)).toEqual(['unregister', window]);
      secondRegistrar.close();
    } finally {
      await bar.close();
      firstRegistrar.close();
    }
  });
});
