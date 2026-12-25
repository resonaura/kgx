/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DBusConnection } from '@kgx/platform-desktop';
import type { Program } from '@kgx/yuzu-registry';
import { fakeBus, type FakeBus } from '../../../packages/platform/desktop/test/dbus/daemon.js';
import { flatpakBackend, hasPackageKit, packageKit } from '../src/services/packages.js';

const NAME = 'org.freedesktop.PackageKit';
const WORK = `${NAME}.Transaction`;
const EDIT: Program = {
  id: 'edit',
  name: 'Edit',
  keywords: [],
  categories: [],
  types: [],
  exec: 'edit',
  terminal: false,
  path: '/usr/share/applications/edit.desktop',
  origin: 'package',
  modified: 0,
  removable: true,
};
const PACKAGE = 'edit;1.0;x86_64;installed';

let bus: FakeBus;
let client: DBusConnection;
let needs: boolean;
let calls: unknown[][];

beforeEach(async () => {
  bus = await fakeBus();
  needs = false;
  calls = [];
  let count = 0;
  bus.daemon = ({ member = '', path, body = [] }) => {
    const tell = (signal: string, signature: string, values: readonly unknown[]): void =>
      bus.signal({ path, interface: WORK, member: signal, signature, body: values });
    if (member === 'ListActivatableNames') return { signature: 'as', body: [[NAME]] };
    if (member === 'CreateTransaction') {
      count += 1;
      return { signature: 'o', body: [`/${count}`] };
    }
    if (member === 'SearchFiles' || member === 'RemovePackages') {
      calls.push([member, ...body]);
      setTimeout(() => {
        const info = member === 'SearchFiles' ? 1 : 13;
        tell('Package', 'uss', [info, PACKAGE, 'An editor']);
        if (needs && member === 'RemovePackages')
          tell('Package', 'uss', [13, 'desktop;2;noarch;installed', 'Everything']);
        tell('Finished', 'uu', [1, 5]);
      });
    }
    return { signature: '', body: [] };
  };
  const socket = connect({ path: bus.path });
  await new Promise((resolve) => socket.once('connect', resolve));
  client = await DBusConnection.connect(socket, 1000);
});
afterEach(async () => {
  client.close();
  await bus.close();
});

it('removes the package of a program after a trial', async () => {
  expect(await hasPackageKit(client)).toBe(true);
  await packageKit(client).remove(EDIT);
  expect(calls).toEqual([
    ['SearchFiles', 4n, [EDIT.path]],
    ['RemovePackages', 4n, [PACKAGE], false, false],
    ['RemovePackages', 0n, [PACKAGE], false, false],
  ]);
});

it('takes nothing along that needs the package', async () => {
  needs = true;
  await expect(packageKit(client).remove(EDIT)).rejects.toThrow('as well: desktop.');
  expect(calls).toHaveLength(2);
});

it('asks Flatpak for its own, where they are', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'flatpak-'));
  const command = join(folder, 'flatpak');
  await writeFile(
    command,
    `#!/bin/sh\necho "$@" >> '${folder}/log'\n[ "$4" = org.example.Busy ] && { echo 'It runs.' >&2; exit 1; }\nexit 0\n`,
    { mode: 0o755 },
  );
  const { remove } = flatpakBackend(command);
  const maps = { ...EDIT, name: 'Maps', flatpak: 'org.example.Maps' };
  await remove(maps);
  await remove({ ...maps, path: '/var/lib/flatpak/exports/share/applications/m.desktop' });
  await expect(remove({ ...maps, flatpak: 'org.example.Busy' })).rejects.toThrow('It runs.');
  await expect(remove({ ...maps, flatpak: '--all' })).rejects.toThrow('does not say');
  expect((await readFile(join(folder, 'log'), 'utf8')).split('\n').slice(0, 2)).toEqual([
    'uninstall --noninteractive --user org.example.Maps',
    'uninstall --noninteractive --system org.example.Maps',
  ]);
  await rm(folder, { recursive: true });
});
