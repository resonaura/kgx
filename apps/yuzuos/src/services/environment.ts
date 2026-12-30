/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DBusConnection } from '@kgx/platform-desktop';

const SYSTEMD = 'org.freedesktop.systemd1';

/** It gives programs the dialogs of the desktop that it finds when it starts, and never looks again. */
const PORTAL = 'xdg-desktop-portal.service';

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
  // One that is older than this desktop would show the files of GTK instead of ours.
  await bus.call({
    destination: SYSTEMD,
    path: '/org/freedesktop/systemd1',
    interface: `${SYSTEMD}.Manager`,
    member: 'TryRestartUnit',
    signature: 'ss',
    body: [PORTAL, 'replace'],
  });
}
