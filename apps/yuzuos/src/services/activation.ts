/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DBusConnection } from '@kgx/platform-desktop';

const FACE = 'org.freedesktop.Application';

/** The path of a program on the bus, as the specification of desktop entries makes it. */
export const pathOf = (id: string): string => `/${id.replaceAll('.', '/').replaceAll('-', '_')}`;

/** Opens a window of a program that runs already. False when it does not. */
export async function activate(bus: DBusConnection, id: string): Promise<boolean> {
  if (!(await bus.hasOwner(id))) return false;
  await bus.call({
    destination: id,
    path: pathOf(id),
    interface: FACE,
    member: 'Activate',
    signature: 'a{sv}',
    body: [new Map()],
  });
  return true;
}

/** Makes this process the one of its program. False when another one is. */
export async function answer(bus: DBusConnection, id: string, open: () => void): Promise<boolean> {
  const activated = (): [] => {
    open();
    return [];
  };
  const unexport = bus.export(pathOf(id), {
    name: FACE,
    methods: { Activate: { in: 'a{sv}', out: '', call: activated } },
  });
  if (await bus.requestName(id)) return true;
  unexport();
  return false;
}
