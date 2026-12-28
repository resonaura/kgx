/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PrivacyPort, TccAuthValue, TccClientType, TccService } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import { fields, plain, text, texts } from '../bus.js';

const PERMISSION_STORE_BUS = 'org.freedesktop.impl.portal.PermissionStore';
const PERMISSION_STORE_PATH = '/org/freedesktop/portal/PermissionStore';

const PERMISSION_STORE_TO_TCC: Readonly<Record<string, TccService>> = {
  'devices:camera': 'camera',
  'devices:microphone': 'microphone',
  'devices:speakers': 'system-audio-only',
  'screencast:screencast': 'screen-recording',
  'screenshot:screenshot': 'screen-recording',
  'location:location': 'location',
  'background:background': 'automation',
  'remote-desktop:remote-desktop': 'accessibility',
  'global-shortcuts:global-shortcuts': 'input-monitoring',
  'bluetooth:bluetooth': 'bluetooth',
};

const TCC_TO_PERMISSION_STORE: Partial<
  Readonly<Record<TccService, readonly [table: string, id: string]>>
> = {
  camera: ['devices', 'camera'],
  microphone: ['devices', 'microphone'],
  'system-audio-only': ['devices', 'speakers'],
  'screen-recording': ['screencast', 'screencast'],
  location: ['location', 'location'],
  accessibility: ['remote-desktop', 'remote-desktop'],
  'input-monitoring': ['global-shortcuts', 'global-shortcuts'],
  bluetooth: ['bluetooth', 'bluetooth'],
};

export function inferClientType(appId: string): TccClientType {
  if (appId.startsWith('/')) return 'executable_path';
  if (
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(appId) &&
    !appId.startsWith('org.yuzuos.')
  ) {
    return 'flatpak_id';
  }
  return 'bundle_id';
}

export function permissionStoreToTccService(table: string, id: string): TccService | null {
  return (
    PERMISSION_STORE_TO_TCC[`${table}:${id}`] ??
    PERMISSION_STORE_TO_TCC[`${table}:${table}`] ??
    null
  );
}

export function tccServiceToPermissionStore(
  service: TccService,
): readonly [table: string, id: string] | null {
  return TCC_TO_PERMISSION_STORE[service] ?? null;
}

/**
 * Establishes bidirectional synchronization between `yuzu-tccd` (`PrivacyPort`)
 * and freedesktop's `org.freedesktop.impl.portal.PermissionStore`.
 */
export async function syncPermissionStore(options: {
  readonly bus: DBusConnection;
  readonly privacy: PrivacyPort;
  readonly resolveAppName: (appId: string) => string;
  readonly report: (message: string) => void;
}): Promise<() => void> {
  const { bus, privacy, resolveAppName, report } = options;
  let syncingFromStore = false;

  const push = async (
    service: TccService,
    client: string,
    authValue: TccAuthValue,
  ): Promise<void> => {
    const mapped = tccServiceToPermissionStore(service);
    if (!mapped || syncingFromStore) return;
    const [table, id] = mapped;
    const perms = authValue === 'allowed' || authValue === 'limited' ? ['yes'] : ['no'];
    try {
      await bus.call({
        destination: PERMISSION_STORE_BUS,
        path: PERMISSION_STORE_PATH,
        interface: PERMISSION_STORE_BUS,
        member: 'SetPermission',
        signature: 'sbssas',
        body: [table, true, id, client, perms],
      });
    } catch {
      // PermissionStore may be absent in headless/nested sessions.
    }
  };

  let prevSnapshot = new Map(
    privacy.state().entries.map((e) => [`${e.service}\0${e.client}`, e.authValue]),
  );
  const unsubPrivacy = privacy.subscribe(() => {
    const nextSnapshot = new Map(
      privacy.state().entries.map((e) => [`${e.service}\0${e.client}`, e.authValue]),
    );
    for (const [key, val] of nextSnapshot) {
      if (prevSnapshot.get(key) !== val) {
        const [svc, client] = key.split('\0');
        if (svc && client) void push(svc as TccService, client, val);
      }
    }
    prevSnapshot = nextSnapshot;
  });

  let unsubSignal: (() => Promise<void>) | null = null;
  try {
    unsubSignal = await bus.subscribe(
      {
        sender: PERMISSION_STORE_BUS,
        path: PERMISSION_STORE_PATH,
        interface: PERMISSION_STORE_BUS,
        member: 'Changed',
      },
      (args: readonly unknown[]) => {
        const table = text(args[0]);
        const id = text(args[1]);
        const deleted = args[2] === true;
        const permissions = fields(plain(args[4]));
        const svc = permissionStoreToTccService(table, id);
        if (!svc) return;
        syncingFromStore = true;
        try {
          if (deleted) {
            privacy.reset(svc);
            return;
          }
          for (const [appId, rawPerms] of Object.entries(permissions)) {
            const values = texts(rawPerms).map((v) => v.toLowerCase());
            const allowed = values.includes('yes') || values.includes('allow');
            privacy.setPermission({
              service: svc,
              client: appId,
              clientType: inferClientType(appId),
              authValue: allowed ? 'allowed' : 'denied',
              authReason: 'user_set',
              appName: resolveAppName(appId),
            });
          }
        } finally {
          syncingFromStore = false;
        }
      },
    );
  } catch (error) {
    report(`PermissionStore signal watch skipped: ${String(error)}`);
  }

  return () => {
    unsubPrivacy();
    void unsubSignal?.().catch(() => undefined);
  };
}
