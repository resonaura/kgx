/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { TccService } from '@kgx/desktop';
import { DBusConnection } from '@kgx/platform-desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { Service } from '../bus.js';
import { TCC_BUS_NAME, TCC_INTERFACE, TCC_OBJECT_PATH } from './names.js';

/** A person may think about it for so long. */
const PATIENCE = 10 * 60_000;

/**
 * Asks the person, through the shell, whether a program may use something. On another desktop
 * there is nobody to ask, and its own rules hold.
 */
export async function askPermission(
  what: TccService,
  program: { readonly id: string; readonly name: string },
  env: Env,
): Promise<boolean> {
  const bus = await DBusConnection.session({ ...env });
  try {
    if (!(await bus.hasOwner(TCC_BUS_NAME))) return true;
    const [answer] = await new Service(bus, TCC_BUS_NAME).call(
      TCC_OBJECT_PATH,
      `${TCC_INTERFACE}.Request`,
      'ssssss',
      [what, program.id, 'bundle_id', program.name, '', ''],
      PATIENCE,
    );
    return answer === 'allowed' || answer === 'limited';
  } finally {
    bus.close();
  }
}
