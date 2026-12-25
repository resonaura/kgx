/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fileURLToPath, pathToFileURL } from 'node:url';
import type { DBusConnection } from '@kgx/platform-desktop';
import { texts } from './bus.js';

const FACE = 'org.freedesktop.Application';

/** The path of a program on the bus, as the specification of desktop entries makes it. */
export const pathOf = (id: string): string => `/${id.replaceAll('.', '/').replaceAll('-', '_')}`;

const SYSTEMD = 'org.freedesktop.systemd1';

/** Tells who starts services for this session where its screen is, or they come up without one. */
export async function tellEnvironment(
  bus: DBusConnection,
  env: Readonly<Record<string, string>>,
): Promise<void> {
  const own = Object.entries(env).filter(([key]) =>
    /^(WAYLAND_DISPLAY|DISPLAY|XDG_CURRENT_DESKTOP|XDG_SESSION_TYPE)$/.test(key),
  );
  await bus.call({
    destination: 'org.freedesktop.DBus',
    path: '/org/freedesktop/DBus',
    interface: 'org.freedesktop.DBus',
    member: 'UpdateActivationEnvironment',
    signature: 'a{ss}',
    body: [new Map(own)],
  });
  if (!(await bus.hasOwner(SYSTEMD))) return;
  await bus.call({
    destination: SYSTEMD,
    path: '/org/freedesktop/systemd1',
    interface: `${SYSTEMD}.Manager`,
    member: 'SetEnvironment',
    signature: 'as',
    body: [own.map(([key, value]) => `${key}=${value}`)],
  });
}

/** Opens a window, or these files, in a program that runs already. False when it does not. */
export async function activate(
  bus: DBusConnection,
  id: string,
  files: readonly string[] = [],
): Promise<boolean> {
  if (!(await bus.hasOwner(id))) return false;
  await bus.call({
    destination: id,
    path: pathOf(id),
    interface: FACE,
    ...(files.length === 0
      ? { member: 'Activate', signature: 'a{sv}', body: [new Map()] }
      : {
          member: 'Open',
          signature: 'asa{sv}',
          body: [
            files.map((one) => (one.startsWith('yuzu:') ? one : pathToFileURL(one).href)),
            new Map(),
          ],
        }),
  });
  return true;
}

/** Makes this process the one of its program. False when another one is. */
export async function answer(
  bus: DBusConnection,
  id: string,
  open: (files: readonly string[]) => void,
): Promise<boolean> {
  const activated = (): [] => {
    open([]);
    return [];
  };
  const opened = ([urls]: readonly unknown[]): [] => {
    open(
      texts(urls).flatMap((url) => {
        if (url.startsWith('yuzu:')) return [url];
        return url.startsWith('file://') ? [fileURLToPath(url)] : [];
      }),
    );
    return [];
  };
  const unexport = bus.export(pathOf(id), {
    name: FACE,
    methods: {
      Activate: { in: 'a{sv}', out: '', call: activated },
      Open: { in: 'asa{sv}', out: '', call: opened },
    },
  });
  if (await bus.requestName(id)) return true;
  unexport();
  return false;
}
