/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MediaStreamKind, TccService } from '@kgx/desktop';
import { DBusConnection } from '@kgx/platform-desktop';
import type { IpcService } from '@kgx/yuzu-host';
import type { Env } from '@kgx/yuzu-registry/node';
import { Service } from '../bus.js';
import { TCC_BUS_NAME, TCC_INTERFACE, TCC_OBJECT_PATH } from './names.js';

/** A person may think about it for so long. */
const PATIENCE = 10 * 60_000;

function askOverIpc(
  ipc: IpcService,
  what: TccService,
  program: { readonly id: string; readonly name: string },
): Promise<boolean> {
  return new Promise((resolve) => {
    const requestId = `tcc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const replyTopic = `privacy:reply:${requestId}`;
    let settled = false;
    const finish = (allowed: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsub();
      resolve(allowed);
    };
    const unsub = ipc.on(replyTopic, ({ data }) => {
      const auth = typeof data === 'object' && data !== null ? Reflect.get(data, 'authValue') : data;
      finish(auth === 'allowed' || auth === 'limited');
    });
    const timer = setTimeout(() => finish(false), PATIENCE);
    void ipc
      .send('shell', 'privacy:request', {
        service: what,
        client: program.id,
        appName: program.name,
        replyTopic,
      })
      .then((sent) => {
        if (!sent) finish(false);
      })
      .catch(() => finish(false));
  });
}

/**
 * Asks the person, through the shell (`yuzu-tccd` over D-Bus or shell IPC), whether a program —
 * system or third-party alike — may access a protected resource. Fails closed inside YuzuOS.
 */
export async function askPermission(
  what: TccService,
  program: { readonly id: string; readonly name: string },
  env: Env,
  ipc?: IpcService,
): Promise<boolean> {
  const insideYuzu = Boolean(env.YUZU_LINK || env.YUZU_SYSTEM);
  try {
    const bus = await DBusConnection.session({ ...env });
    try {
      if (await bus.hasOwner(TCC_BUS_NAME)) {
        const [answer] = await new Service(bus, TCC_BUS_NAME).call(
          TCC_OBJECT_PATH,
          `${TCC_INTERFACE}.Request`,
          'ssssss',
          [what, program.id, 'bundle_id', program.name, '', ''],
          PATIENCE,
        );
        return answer === 'allowed' || answer === 'limited';
      }
    } finally {
      bus.close();
    }
  } catch {
    // Fall through to shell IPC when D-Bus is unavailable.
  }
  if (ipc) return askOverIpc(ipc, what, program);
  // Outside YuzuOS (standalone desktop) the host OS enforces its own permissions;
  // inside YuzuOS we NEVER silently bypass TCC when the daemon is unreachable.
  return !insideYuzu;
}

/** Reports active camera/microphone/screen usage directly to the YuzuOS Menu Bar privacy monitor. */
export function reportPrivacyActivity(
  ipc: IpcService | undefined,
  event: {
    readonly kind: MediaStreamKind;
    readonly active: boolean;
    readonly app: { readonly id: string; readonly name: string };
    readonly deviceName?: string;
  },
): void {
  if (!ipc) return;
  void ipc
    .send('shell', 'privacy:activity', {
      id: `${event.app.id}:${event.kind}`,
      kind: event.kind,
      active: event.active,
      appId: event.app.id,
      appName: event.app.name,
      ...(event.deviceName ? { deviceName: event.deviceName } : {}),
    })
    .catch(() => undefined);
}
