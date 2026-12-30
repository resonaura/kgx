/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PrivacyPort, TccService } from '@kgx/desktop';
import { Variant, type DBusConnection } from '@kgx/platform-desktop';
import { fields, plain, text } from '../bus.js';
import {
  inferClientType,
  permissionStoreToTccService,
  syncPermissionStore,
  tccServiceToPermissionStore,
} from './permission-store.js';

export { inferClientType, permissionStoreToTccService, tccServiceToPermissionStore };

export const PRIVACY_PORTAL_NAME = 'org.freedesktop.impl.portal.desktop.yuzuos';
const PORTAL_PATH = '/org/freedesktop/portal/desktop';
const REQUEST_IFACE = 'org.freedesktop.impl.portal.Request';
const SESSION_IFACE = 'org.freedesktop.impl.portal.Session';

/** The only kind of source that there is: a whole screen. */
const MONITOR = 1;
const RESPONSE = { ok: 0, cancelled: 1, other: 2 } as const;

export interface ScreenCastSessionRecord {
  readonly handle: string;
  readonly appId: string;
  readonly types: number;
  readonly started: boolean;
  /** The program that asks, as the bus knows it. */
  readonly process?: number | undefined;
}

/** A live picture in PipeWire. */
export interface ScreenCastNode {
  readonly id: number;
  readonly width: number;
  readonly height: number;
}

export interface PrivacyPortalOptions {
  readonly bus: DBusConnection;
  readonly privacy: PrivacyPort;
  readonly resolveAppName?: (appId: string) => string;
  readonly onScreenCastStart?: (
    session: ScreenCastSessionRecord,
  ) => Promise<ScreenCastNode | null> | ScreenCastNode | null;
  /** Whether the shell itself started this program to send the screen somewhere. */
  readonly isOwnShare?: (process: number) => boolean;
  readonly onScreenCastStop?: (handle: string) => void;
  readonly onScreenshot?: (
    appId: string,
    options: Readonly<Record<string, unknown>>,
  ) => Promise<string | null>;
  /** Lets the person choose a color of the screen, in sRGB from 0 to 1. Null when they did not. */
  readonly onPickColor?: (
    signal: AbortSignal,
  ) => Promise<readonly [r: number, g: number, b: number] | null>;
  readonly report?: (message: string) => void;
}

/** The process behind a request: its path holds the name of its connection, `1_42` for `:1.42`. */
async function asker(bus: DBusConnection, handle: string): Promise<number | undefined> {
  const name = /\/request\/([^/]+)\//.exec(handle)?.[1];
  if (!name) return undefined;
  const [process] = await bus
    .call({
      destination: 'org.freedesktop.DBus',
      path: '/org/freedesktop/DBus',
      interface: 'org.freedesktop.DBus',
      member: 'GetConnectionUnixProcessID',
      signature: 's',
      body: [`:${name.replaceAll('_', '.')}`],
    })
    .catch(() => []);
  return typeof process === 'number' ? process : undefined;
}

/**
 * Implements `xdg-desktop-portal-yuzu` (`org.freedesktop.impl.portal.desktop.yuzuos`)
 * handling `Access`, `Camera`, `ScreenCast`, `Screenshot`, `GlobalShortcuts`, `Background`,
 * and `Location`, synchronized bidirectionally with `org.freedesktop.impl.portal.PermissionStore`.
 */
export async function openPrivacyPortal(options: PrivacyPortalOptions): Promise<() => void> {
  const {
    bus,
    privacy,
    resolveAppName = (id) => id,
    onScreenCastStart,
    isOwnShare = () => false,
    onScreenCastStop,
    onScreenshot,
    onPickColor,
    report = () => undefined,
  } = options;

  const sessions = new Map<
    string,
    { readonly appId: string; types: number; started: boolean; unexport: () => void }
  >();
  const unexports: (() => void)[] = [];

  const exportRequest = (
    handle: string,
  ): { readonly signal: AbortSignal; readonly close: () => void } => {
    const controller = new AbortController();
    const unexport = bus.export(handle, {
      name: REQUEST_IFACE,
      methods: {
        Close: {
          in: '',
          out: '',
          call: () => {
            controller.abort();
            return [];
          },
        },
      },
    });
    return { signal: controller.signal, close: unexport };
  };

  const stopPermissionStoreSync = await syncPermissionStore({
    bus,
    privacy,
    resolveAppName,
    report,
  });

  const ensureAuthorized = async (
    service: TccService,
    appId: string,
    usageDescription?: string,
  ): Promise<boolean> => {
    const client = appId || 'unknown.client';
    const outcome = await privacy.request({
      service,
      client,
      clientType: inferClientType(client),
      appName: resolveAppName(client),
      ...(usageDescription ? { usageDescription } : {}),
    });
    return outcome.authValue === 'allowed' || outcome.authValue === 'limited';
  };

  // 1. org.freedesktop.impl.portal.Access
  unexports.push(
    bus.export(PORTAL_PATH, {
      name: 'org.freedesktop.impl.portal.Access',
      methods: {
        AccessDialog: {
          in: 'ossssssa{sv}',
          out: 'ua{sv}',
          call: async ([handle, appId, , title, subtitle, body, rawOptions]) => {
            const req = exportRequest(text(handle));
            try {
              const app = text(appId);
              const opts = fields(plain(rawOptions));
              const hint = `${text(title)} ${text(subtitle)} ${text(body)}`.toLowerCase();
              const svc: TccService = hint.includes('camera')
                ? 'camera'
                : hint.includes('microphone') || hint.includes('audio')
                  ? 'microphone'
                  : hint.includes('location')
                    ? 'location'
                    : hint.includes('screen')
                      ? 'screen-recording'
                      : 'files-and-folders';
              const ok = await ensureAuthorized(
                svc,
                app,
                text(body) || text(subtitle) || text(opts.reason),
              );
              return [ok ? RESPONSE.ok : RESPONSE.cancelled, new Map()];
            } finally {
              req.close();
            }
          },
        },
      },
    }),
  );

  // 2. org.freedesktop.impl.portal.Camera
  unexports.push(
    bus.export(PORTAL_PATH, {
      name: 'org.freedesktop.impl.portal.Camera',
      properties: { IsCameraPresent: { signature: 'b', get: () => true } },
      methods: {
        AccessCamera: {
          in: 'ossa{sv}',
          out: 'ua{sv}',
          call: async ([handle, appId]) => {
            const req = exportRequest(text(handle));
            try {
              const ok = await ensureAuthorized('camera', text(appId));
              return [ok ? RESPONSE.ok : RESPONSE.cancelled, new Map()];
            } finally {
              req.close();
            }
          },
        },
      },
    }),
  );

  // 3. org.freedesktop.impl.portal.ScreenCast
  unexports.push(
    bus.export(PORTAL_PATH, {
      name: 'org.freedesktop.impl.portal.ScreenCast',
      properties: {
        AvailableSourceTypes: { signature: 'u', get: () => MONITOR },
        AvailableCursorModes: { signature: 'u', get: () => 7 },
        version: { signature: 'u', get: () => 4 },
      },
      methods: {
        CreateSession: {
          in: 'oosa{sv}',
          out: 'ua{sv}',
          call: ([handle, sessionHandle, appId]) => {
            const req = exportRequest(text(handle));
            const sHandle = text(sessionHandle);
            const app = text(appId);
            const unexportSession = bus.export(sHandle, {
              name: SESSION_IFACE,
              methods: {
                Close: {
                  in: '',
                  out: '',
                  call: () => {
                    const entry = sessions.get(sHandle);
                    if (entry) {
                      sessions.delete(sHandle);
                      entry.unexport();
                      onScreenCastStop?.(sHandle);
                    }
                    return [];
                  },
                },
              },
            });
            sessions.set(sHandle, {
              appId: app,
              types: 1,
              started: false,
              unexport: unexportSession,
            });
            req.close();
            return [RESPONSE.ok, new Map()];
          },
        },
        SelectSources: {
          in: 'oosa{sv}',
          out: 'ua{sv}',
          call: ([handle, sessionHandle, , rawOptions]) => {
            const req = exportRequest(text(handle));
            const sHandle = text(sessionHandle);
            const entry = sessions.get(sHandle);
            const opts = fields(plain(rawOptions));
            if (entry && typeof opts.types === 'number') entry.types = opts.types;
            req.close();
            return [entry ? RESPONSE.ok : RESPONSE.other, new Map()];
          },
        },
        Start: {
          in: 'oossa{sv}',
          out: 'ua{sv}',
          call: async ([handle, sessionHandle, appId]) => {
            const req = exportRequest(text(handle));
            try {
              const sHandle = text(sessionHandle);
              const entry = sessions.get(sHandle);
              const app = text(appId) || entry?.appId || 'unknown.client';
              const process = await asker(bus, text(handle));
              const own = process !== undefined && isOwnShare(process);
              const ok = own || (await ensureAuthorized('screen-recording', app));
              if (!ok || !entry) return [RESPONSE.cancelled, new Map()];
              entry.started = true;
              const node =
                (await onScreenCastStart?.({
                  handle: sHandle,
                  appId: app,
                  types: entry.types,
                  started: true,
                  process,
                })) ?? null;
              // A stream that never comes would leave the program waiting for a picture.
              if (!node) return [RESPONSE.other, new Map()];
              const about = new Map<string, Variant>([
                ['source_type', new Variant('u', MONITOR)],
                ['size', new Variant('(ii)', [node.width, node.height])],
                ['position', new Variant('(ii)', [0, 0])],
              ]);
              const streams = [[node.id, about]];
              return [
                RESPONSE.ok,
                new Map<string, Variant>([['streams', new Variant('a(ua{sv})', streams)]]),
              ];
            } finally {
              req.close();
            }
          },
        },
      },
    }),
  );

  // 4. org.freedesktop.impl.portal.Screenshot
  unexports.push(
    bus.export(PORTAL_PATH, {
      name: 'org.freedesktop.impl.portal.Screenshot',
      methods: {
        Screenshot: {
          in: 'ossa{sv}',
          out: 'ua{sv}',
          call: async ([handle, appId, , rawOptions]) => {
            const req = exportRequest(text(handle));
            try {
              const app = text(appId);
              const ok = await ensureAuthorized('screen-recording', app);
              if (!ok) return [RESPONSE.cancelled, new Map()];
              const uri = await onScreenshot?.(app, fields(plain(rawOptions)));
              if (!uri) return [RESPONSE.other, new Map()];
              return [RESPONSE.ok, new Map([['uri', new Variant('s', uri)]])];
            } finally {
              req.close();
            }
          },
        },
        PickColor: {
          in: 'ossa{sv}',
          out: 'ua{sv}',
          call: async ([handle, appId]) => {
            const req = exportRequest(text(handle));
            try {
              const ok = await ensureAuthorized('screen-recording', text(appId));
              if (!ok) return [RESPONSE.cancelled, new Map()];
              // A color that nobody has read would be worse than none.
              if (!onPickColor) return [RESPONSE.other, new Map()];
              const color = await onPickColor(req.signal);
              if (!color) return [RESPONSE.cancelled, new Map()];
              return [RESPONSE.ok, new Map([['color', new Variant('(ddd)', [...color])]])];
            } finally {
              req.close();
            }
          },
        },
      },
    }),
  );

  // 5. org.freedesktop.impl.portal.GlobalShortcuts
  unexports.push(
    bus.export(PORTAL_PATH, {
      name: 'org.freedesktop.impl.portal.GlobalShortcuts',
      properties: { version: { signature: 'u', get: () => 1 } },
      methods: {
        CreateSession: {
          in: 'oosa{sv}',
          out: 'ua{sv}',
          call: async ([handle, , appId]) => {
            const req = exportRequest(text(handle));
            try {
              const ok = await ensureAuthorized('input-monitoring', text(appId));
              return [ok ? RESPONSE.ok : RESPONSE.cancelled, new Map()];
            } finally {
              req.close();
            }
          },
        },
        BindShortcuts: {
          in: 'oosa(sa{sv})sa{sv}',
          out: 'ua{sv}',
          call: async ([handle, , appId, shortcuts]) => {
            const req = exportRequest(text(handle));
            try {
              const ok = await ensureAuthorized('input-monitoring', text(appId));
              return [
                ok ? RESPONSE.ok : RESPONSE.cancelled,
                ok
                  ? new Map([['shortcuts', new Variant('a(sa{sv})', shortcuts ?? [])]])
                  : new Map(),
              ];
            } finally {
              req.close();
            }
          },
        },
        ListShortcuts: {
          in: 'oos',
          out: 'ua{sv}',
          call: () => [RESPONSE.ok, new Map([['shortcuts', new Variant('a(sa{sv})', [])]])],
        },
      },
    }),
  );

  // 6. org.freedesktop.impl.portal.Background
  unexports.push(
    bus.export(PORTAL_PATH, {
      name: 'org.freedesktop.impl.portal.Background',
      methods: {
        GetAppState: { in: '', out: 'a{sv}', call: () => [new Map()] },
        NotifyBackground: {
          in: 'ossa{sv}',
          out: 'ua{sv}',
          call: async ([handle, appId]) => {
            const req = exportRequest(text(handle));
            try {
              const ok = await ensureAuthorized('automation', text(appId));
              return [
                ok ? RESPONSE.ok : RESPONSE.cancelled,
                new Map([['result', new Variant('u', ok ? 2 : 0)]]),
              ];
            } finally {
              req.close();
            }
          },
        },
        EnableAutostart: {
          in: 'sbasu',
          out: 'b',
          call: async ([appId]) => [await ensureAuthorized('automation', text(appId))],
        },
      },
    }),
  );

  // 7. org.freedesktop.impl.portal.Location
  unexports.push(
    bus.export(PORTAL_PATH, {
      name: 'org.freedesktop.impl.portal.Location',
      methods: {
        CreateSession: {
          in: 'oosa{sv}',
          out: 'ua{sv}',
          call: async ([handle, , appId]) => {
            const req = exportRequest(text(handle));
            try {
              const ok = await ensureAuthorized('location', text(appId));
              return [ok ? RESPONSE.ok : RESPONSE.cancelled, new Map()];
            } finally {
              req.close();
            }
          },
        },
        Start: {
          in: 'oossa{sv}',
          out: 'ua{sv}',
          call: async ([handle, , appId]) => {
            const req = exportRequest(text(handle));
            try {
              const ok = await ensureAuthorized('location', text(appId));
              return [ok ? RESPONSE.ok : RESPONSE.cancelled, new Map()];
            } finally {
              req.close();
            }
          },
        },
      },
    }),
  );

  const owned = await bus.requestName(PRIVACY_PORTAL_NAME).catch(() => false);
  if (!owned) report(`Could not claim ${PRIVACY_PORTAL_NAME} on D-Bus.`);

  return () => {
    stopPermissionStoreSync();
    for (const entry of sessions.values()) entry.unexport();
    sessions.clear();
    for (const fn of unexports) fn();
  };
}
