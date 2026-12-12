/* SPDX-License-Identifier: Apache-2.0. */
import { UnsupportedError, type AppHost } from '../port/services.js';
import { fileDialogs } from '../port/files.js';
import {
  electronAppChannels,
  type AppDescription,
  type AppReply,
  type AppRequest,
  type ElectronAppChannels,
} from './protocol.js';
import { parseAppRequest } from './validation.js';

/** Implemented by @kgx/host-electron's ElectronIpcRouter, after attach(window). */
export interface AppIpcRouter {
  handle(channel: string, fn: (...args: unknown[]) => unknown): () => void;
  send(channel: string, payload: unknown): void;
}

function dispatch(host: AppHost, request: AppRequest): Promise<unknown> {
  // Keep the discriminant with its tuple; no renderer-supplied property access.
  switch (request.op) {
    case 'window.setTitle':
      return host.window.setTitle(...request.args);
    case 'window.activate':
      return host.window.activate();
    case 'window.minimize':
      return host.window.minimize();
    case 'window.zoom':
      return host.window.zoom();
    case 'window.toggleFullscreen':
      return host.window.toggleFullscreen();
    case 'window.state':
      return host.window.state();
    case 'clipboard.readText':
      return host.clipboard.readText();
    case 'clipboard.writeText':
      return host.clipboard.writeText(...request.args);
    case 'notifications.notify':
      return host.notifications.notify(...request.args);
    case 'notifications.dismiss':
      return host.notifications.dismiss(...request.args);
    case 'dialogs.openPaths':
      return host.dialogs.openPaths(...request.args);
    case 'dialogs.savePath':
      return host.dialogs.savePath(...request.args);
    case 'files.open':
      return fileDialogs(host).open(...request.args);
    case 'files.save':
      return fileDialogs(host).save(...request.args);
    case 'secureStorage.get':
      return host.secureStorage.get(...request.args);
    case 'secureStorage.set':
      return host.secureStorage.set(...request.args);
    case 'secureStorage.delete':
      return host.secureStorage.delete(...request.args);
    case 'appearance.colorScheme':
      return host.appearance.colorScheme();
  }
}

export function describeAppHost(host: AppHost): AppDescription {
  return {
    platform: host.platform,
    files: {
      openSupport: fileDialogs(host).openSupport,
      saveSupport: fileDialogs(host).saveSupport,
    },
    support: {
      window: host.window.support,
      clipboard: host.clipboard.support,
      notifications: host.notifications.support,
      dialogs: host.dialogs.support,
      secureStorage: host.secureStorage.support,
      appearance: host.appearance.support,
    },
  };
}

/** Binds only this port's channels; disposal leaves unrelated window handlers intact. */
export function bindElectronAppHost(
  router: AppIpcRouter,
  host: AppHost,
  channels: ElectronAppChannels = electronAppChannels(),
): () => void {
  const stops: Array<() => void> = [];
  try {
    stops.push(router.handle(channels.describe, () => describeAppHost(host)));
    stops.push(
      router.handle(channels.invoke, async (...args): Promise<AppReply> => {
        try {
          if (args.length !== 1) throw new TypeError('Invalid app host request.');
          return { ok: true, value: await dispatch(host, parseAppRequest(args[0])) };
        } catch (error) {
          const message = error instanceof Error ? error.message : 'App host call failed.';
          return {
            ok: false,
            message,
            ...(error instanceof UnsupportedError
              ? {
                  unsupported: {
                    service: error.service,
                    os: error.os,
                    engine: error.engine,
                    reason: error.reason,
                  },
                }
              : {}),
          };
        }
      }),
    );
    if (host.notifications.support.supported)
      stops.push(
        host.notifications.onResponse((value) =>
          router.send(channels.event, { type: 'notification', value }),
        ),
      );
    if (host.appearance.support.supported)
      stops.push(
        host.appearance.onChange((value) =>
          router.send(channels.event, { type: 'appearance', value }),
        ),
      );
  } catch (error) {
    for (const stop of stops.reverse()) stop();
    throw error;
  }
  return () => {
    for (const stop of stops.splice(0).reverse()) stop();
  };
}
