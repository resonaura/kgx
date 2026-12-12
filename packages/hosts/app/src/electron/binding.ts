/* SPDX-License-Identifier: Apache-2.0. */
import { UnsupportedError, type AppHost } from '../port/services.js';
import { fileDialogs } from '../port/files.js';
import {
  electronAppChannels,
  type AppDescription,
  type AppEvent,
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

/** Per-binding state the lifecycle operations change; not host methods. */
interface Controls {
  watchQuit(): void;
  quitReady(id: number): void;
  watchLaunch(): void;
}

async function dispatch(host: AppHost, request: AppRequest, controls: Controls): Promise<unknown> {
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
    case 'lifecycle.quit':
      return host.lifecycle.quit();
    case 'lifecycle.watchQuit':
      return controls.watchQuit();
    case 'lifecycle.quitReady':
      return controls.quitReady(...request.args);
    case 'instance.requestLock':
      return host.instance.requestLock();
    case 'launch.watch':
      return controls.watchLaunch();
    case 'applicationMenu.set':
      return host.applicationMenu.set(...request.args);
    case 'tray.set':
      return host.tray.set(...request.args);
    case 'tray.remove':
      return host.tray.remove();
    case 'power.onBattery':
      return host.power.onBattery();
    case 'power.idleSeconds':
      return host.power.idleSeconds();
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
      lifecycle: host.lifecycle.support,
      instance: host.instance.support,
      launch: host.launch.support,
      applicationMenu: host.applicationMenu.support,
      tray: host.tray.support,
      power: host.power.support,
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
  // Quits wait for the renderer's listeners: each before-quit event resolves when it answers.
  const waiting = new Map<number, () => void>();
  let lastQuit = 0;
  let watchingQuit = false;
  let watchingLaunch = false;
  const controls: Controls = {
    watchQuit() {
      if (watchingQuit) return;
      stops.push(
        host.lifecycle.onBeforeQuit(
          () =>
            new Promise<void>((resolve) => {
              const id = ++lastQuit;
              waiting.set(id, resolve);
              router.send(channels.event, { type: 'before-quit', id });
            }),
        ),
      );
      watchingQuit = true;
    },
    quitReady(id) {
      waiting.get(id)?.();
      waiting.delete(id);
    },
    watchLaunch() {
      if (watchingLaunch) return;
      stops.push(
        host.launch.onOpen((value) => router.send(channels.event, { type: 'launch', value })),
      );
      watchingLaunch = true;
    },
  };
  stops.push(() => {
    // An unbound renderer can no longer answer; let a pending quit go on.
    for (const resolve of waiting.values()) resolve();
    waiting.clear();
  });
  try {
    stops.push(router.handle(channels.describe, () => describeAppHost(host)));
    stops.push(
      router.handle(channels.invoke, async (...args): Promise<AppReply> => {
        try {
          if (args.length !== 1) throw new TypeError('Invalid app host request.');
          return { ok: true, value: await dispatch(host, parseAppRequest(args[0]), controls) };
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
    const send = (event: AppEvent) => router.send(channels.event, event);
    if (host.applicationMenu.support.supported)
      stops.push(
        host.applicationMenu.onSelect((id) => send({ type: 'menu', source: 'application', id })),
      );
    if (host.tray.support.supported) {
      stops.push(host.tray.onSelect((id) => send({ type: 'menu', source: 'tray', id })));
      stops.push(host.tray.onClick(() => send({ type: 'tray-click' })));
    }
    if (host.power.support.supported)
      stops.push(host.power.onChange((value) => send({ type: 'power', value })));
    if (host.instance.support.supported)
      stops.push(
        host.instance.onSecondLaunch((value) =>
          router.send(channels.event, { type: 'second-launch', value }),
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
