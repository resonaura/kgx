/* SPDX-License-Identifier: Apache-2.0. */
import { configurePlatform, registerCapabilities } from '../platform.js';
import {
  SERVICE_NAMES,
  UnsupportedError,
  type AppHost,
  type ColorScheme,
  type NotificationResponse,
  type WindowState,
} from '../port/services.js';
import {
  unavailableAppearance,
  unavailableClipboard,
  unavailableDialogs,
  unavailableInstance,
  unavailableLaunch,
  unavailableLifecycle,
  unavailableNotifications,
  unavailableSecureStorage,
  unavailableWindow,
} from '../port/unavailable.js';
import {
  LaunchQueue,
  QuitListeners,
  parseSecondLaunch,
  type LaunchRequest,
  type SecondLaunch,
} from '../port/lifecycle.js';
import type { AppRequest, ElectronAppBridge } from './protocol.js';
import { rendererFileDialogs } from './files.js';
export type { ElectronAppBridge } from './protocol.js';

export interface ElectronRendererAppHost extends AppHost {
  dispose(): void;
}

function state(value: unknown): WindowState {
  if (!value || typeof value !== 'object') throw new Error('Invalid window state.');
  const v = value as Record<string, unknown>;
  const insets = v.insets as Record<string, unknown> | undefined;
  const size = (n: unknown): number => {
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0)
      throw new Error('Invalid window size.');
    return n;
  };
  const flag = (v: unknown): boolean => {
    if (typeof v !== 'boolean') throw new Error('Invalid window flag.');
    return v;
  };
  if (!insets) throw new Error('Invalid window insets.');
  return {
    width: size(v.width),
    height: size(v.height),
    active: flag(v.active),
    fullscreen: flag(v.fullscreen),
    maximized: flag(v.maximized),
    insets: {
      top: size(insets.top),
      right: size(insets.right),
      bottom: size(insets.bottom),
      left: size(insets.left),
    },
  };
}

function launchRequest(value: unknown): LaunchRequest | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const kind: unknown = Reflect.get(value, 'kind');
  const text: unknown = Reflect.get(value, kind === 'url' ? 'url' : 'path');
  if (typeof text !== 'string') return undefined;
  if (kind === 'url') return { kind, url: text };
  return kind === 'file' ? { kind, path: text } : undefined;
}

// Main bounds every quit; this only keeps a hung renderer listener from waiting forever.
const RENDERER_QUIT_TIMEOUT_MS = 60_000;

function nullableText(value: unknown): string | null {
  if (value !== null && typeof value !== 'string') throw new Error('Invalid app host text result.');
  return value;
}

/** Connects the shared host port in an isolated renderer; contains no Electron or Node imports. */
export async function createElectronAppHost(
  bridge: ElectronAppBridge,
): Promise<ElectronRendererAppHost> {
  const { platform, support, files } = await bridge.describe();
  let disposed = false;
  const invoke = async (request: AppRequest): Promise<unknown> => {
    if (disposed) throw new Error('Electron app host is disposed.');
    const reply = await bridge.invoke(request);
    if (reply.ok) return reply.value;
    const e = reply.unsupported;
    if (e) throw new UnsupportedError(e.service, e.os, e.engine, e.reason);
    throw new Error(reply.message);
  };
  const run = async (request: AppRequest): Promise<void> => {
    await invoke(request);
  };
  const responses = new Set<(value: NotificationResponse) => void>();
  const changes = new Set<(value: ColorScheme) => void>();
  const secondLaunches = new Set<(value: SecondLaunch) => void>();
  const quitListeners = new QuitListeners(RENDERER_QUIT_TIMEOUT_MS);
  const launches = new LaunchQueue();
  const report = (error: unknown) =>
    queueMicrotask(() => {
      throw error;
    });
  const subscribe = <T>(listeners: Set<(value: T) => void>, listener: (value: T) => void) => {
    if (disposed) throw new Error('Electron app host is disposed.');
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const stop = bridge.onEvent((event) => {
    if (disposed) return;
    if (event.type === 'notification') for (const each of responses) each(event.value);
    if (event.type === 'appearance') for (const each of changes) each(event.value);
    if (event.type === 'before-quit')
      void quitListeners
        .run()
        .then(() => run({ op: 'lifecycle.quitReady', args: [event.id] }))
        .catch(report);
    if (event.type === 'second-launch') {
      const value = parseSecondLaunch(event.value);
      for (const each of secondLaunches) each(value);
    }
    if (event.type === 'launch') {
      const value = launchRequest(event.value);
      if (value) launches.push(value);
    }
  });
  const host: ElectronRendererAppHost = {
    platform,
    window: support.window.supported
      ? {
          support: support.window,
          setTitle: (title) => run({ op: 'window.setTitle', args: [title] }),
          activate: () => run({ op: 'window.activate', args: [] }),
          minimize: () => run({ op: 'window.minimize', args: [] }),
          zoom: () => run({ op: 'window.zoom', args: [] }),
          toggleFullscreen: () => run({ op: 'window.toggleFullscreen', args: [] }),
          state: async () => state(await invoke({ op: 'window.state', args: [] })),
        }
      : unavailableWindow(platform, support.window.reason),
    clipboard: support.clipboard.supported
      ? {
          support: support.clipboard,
          readText: async () => nullableText(await invoke({ op: 'clipboard.readText', args: [] })),
          writeText: (text) => run({ op: 'clipboard.writeText', args: [text] }),
        }
      : unavailableClipboard(platform, support.clipboard.reason),
    notifications: support.notifications.supported
      ? {
          support: support.notifications,
          notify: (notice) => run({ op: 'notifications.notify', args: [notice] }),
          dismiss: (tag) => run({ op: 'notifications.dismiss', args: [tag] }),
          onResponse: (listener) => subscribe(responses, listener),
        }
      : unavailableNotifications(platform, support.notifications.reason),
    dialogs: {
      ...(support.dialogs.supported
        ? {
            support: support.dialogs,
            async openPaths(options) {
              const value = await invoke({ op: 'dialogs.openPaths', args: [options] });
              if (value === null) return null;
              if (!Array.isArray(value) || !value.every((v) => typeof v === 'string'))
                throw new Error('Invalid dialog paths.');
              return value;
            },
            savePath: async (options) =>
              nullableText(await invoke({ op: 'dialogs.savePath', args: [options] })),
          }
        : unavailableDialogs(platform, support.dialogs.reason)),
      files: rendererFileDialogs(files, platform, invoke),
    },
    secureStorage: support.secureStorage.supported
      ? {
          support: support.secureStorage,
          get: async (account) =>
            nullableText(await invoke({ op: 'secureStorage.get', args: [account] })),
          set: (account, secret) => run({ op: 'secureStorage.set', args: [account, secret] }),
          async delete(account) {
            const value = await invoke({ op: 'secureStorage.delete', args: [account] });
            if (typeof value !== 'boolean') throw new Error('Invalid secure storage result.');
            return value;
          },
        }
      : unavailableSecureStorage(platform, support.secureStorage.reason),
    appearance: support.appearance.supported
      ? {
          support: support.appearance,
          async colorScheme() {
            const value = await invoke({ op: 'appearance.colorScheme', args: [] });
            if (value !== 'light' && value !== 'dark') throw new Error('Invalid color scheme.');
            return value;
          },
          onChange: (listener) => subscribe(changes, listener),
        }
      : unavailableAppearance(platform, support.appearance.reason),
    lifecycle: support.lifecycle.supported
      ? {
          support: support.lifecycle,
          quit: () => run({ op: 'lifecycle.quit', args: [] }),
          onBeforeQuit(listener) {
            if (disposed) throw new Error('Electron app host is disposed.');
            return quitListeners.add(listener);
          },
        }
      : unavailableLifecycle(platform, support.lifecycle.reason),
    instance: support.instance.supported
      ? {
          support: support.instance,
          async requestLock() {
            const value = await invoke({ op: 'instance.requestLock', args: [] });
            if (typeof value !== 'boolean') throw new Error('Invalid instance lock result.');
            return value;
          },
          onSecondLaunch: (listener) => subscribe(secondLaunches, listener),
        }
      : unavailableInstance(platform, support.instance.reason),
    launch: support.launch.supported
      ? {
          support: support.launch,
          onOpen(listener) {
            if (disposed) throw new Error('Electron app host is disposed.');
            return launches.subscribe(listener);
          },
        }
      : unavailableLaunch(platform, support.launch.reason),
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      changes.clear();
      responses.clear();
      secondLaunches.clear();
    },
  };
  // Quits wait for this renderer's listeners, and launch requests flow here from now on; the
  // ones that came before the app subscribes wait in `launches`.
  if (support.lifecycle.supported) await run({ op: 'lifecycle.watchQuit', args: [] });
  if (support.launch.supported) await run({ op: 'launch.watch', args: [] });
  configurePlatform(platform);
  registerCapabilities({
    ...Object.fromEntries(SERVICE_NAMES.map((name) => [name, host[name].support.supported])),
    'files.open': host.dialogs.files?.openSupport.supported ?? false,
    'files.save': host.dialogs.files?.saveSupport.supported ?? false,
  });
  return host;
}
