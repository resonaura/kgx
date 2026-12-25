/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { ClientWindow } from '@kgx/compositor';
import {
  createValue,
  SETTINGS,
  settingsOf,
  type DesktopPorts,
  type DesktopShell,
  type SettingsPort,
} from '@kgx/desktop';
import { createAppIcons } from '@kgx/icons/node';
import { DBusConnection } from '@kgx/platform-desktop';
import { FRAME } from '@kgx/shell';
import type { Compositor } from '@kgx/spaces';
import { Hub, openLink } from '@kgx/yuzu-host/node';
import { infoOf } from '@kgx/yuzu-registry';
import { findBundles } from '@kgx/yuzu-registry/node';
import { cacheFolder, programsFile, readApps, stateFile, type Env } from './apps/folders.js';
import { ownerOf, createApps } from './apps/port.js';
import { IconThemes } from './apps/theme.js';
import { plainOf } from './host/settings.js';
import { activate } from './services/activation.js';
import { openBluetooth } from './services/bluetooth.js';
import { Service } from './services/bus.js';
import { openWifi } from './services/network.js';
import { openNotices } from './services/notices.js';
import { openBattery } from './services/power.js';
import { openDisplay, openSession } from './services/session.js';
import { followSettings, isChange, shareSettings } from './services/settings.js';
import { openSound } from './services/sound.js';
import { openStore } from './services/store.js';
import { openTexts } from './services/texts.js';

export interface SystemOptions {
  readonly compositor: Compositor;
  readonly env: Env;
  /** Where the bundles of the system are. */
  readonly bundles?: string;
  readonly leave: () => void;
  readonly report: (message: string) => void;
}

export interface System {
  readonly ports: DesktopPorts;
  /** Once there is a shell: its settings for other processes, and the program of the desktop. */
  readonly begin: (shell: DesktopShell) => void;
  readonly stop: () => void;
}

const SYSTEM_BUS = '/run/dbus/system_bus_socket';

async function systemBus(): Promise<DBusConnection> {
  const socket = connect({ path: SYSTEM_BUS });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('error', reject);
  });
  return DBusConnection.connect(socket, process.getuid?.() ?? 0);
}

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const nothing = (): void => undefined;
/** In the place of a service that this computer does not have. The shell hides what is not there. */
const absent = <State,>(state: State) => {
  const { state: read, subscribe } = createValue(state);
  return { state: read, subscribe };
};

/** The ports of a Linux system. A service that is missing leaves the others alone. */
export async function openSystem(options: SystemOptions): Promise<System> {
  const { compositor, env, leave, report } = options;
  const stops: (() => void)[] = [];
  const attempt = async <Value,>(
    name: string,
    open: () => Promise<Value>,
  ): Promise<Value | null> => {
    try {
      return await open();
    } catch (error) {
      report(`${name}: ${String(error)}`);
      return null;
    }
  };
  /** Opens a service that has something to stop. */
  const start = async <Port,>(
    name: string,
    open: () => Promise<{ readonly port: Port; readonly stop: () => void }>,
  ): Promise<Port | null> => {
    const opened = await attempt(name, open);
    if (opened) stops.push(opened.stop);
    return opened?.port ?? null;
  };

  const entries = await readApps(env, [here('../share')]);
  const icons = createAppIcons({ cacheRoot: `${cacheFolder(env)}/icons` });
  stops.push(() => void icons.dispose().catch((error: unknown) => report(String(error))));
  const system = await attempt('System bus', systemBus);
  const session = await attempt('Session bus', () => DBusConnection.session({ ...env }));
  const { bundles, broken } = await findBundles(options.bundles ?? here('../dist/programs'));
  for (const { path, reason } of broken) report(`${path}: ${reason}`);
  if (bundles.length === 0) report('There are no bundles: `pnpm build:programs` makes them.');
  const hub = new Hub({
    texts: openTexts(openStore(programsFile(env), report), report),
    apps: [
      ...bundles.map(({ manifest }) => infoOf(manifest, true)),
      ...entries.map(({ id, name }) => ({ id, name, categories: [], opens: [], system: false })),
    ],
    launch: (id, files) => apps.open(id, files),
  });
  stops.push(() => hub.dispose());
  // Before there is a shell there is nothing to tell, and its programs do not run yet.
  const settings = createValue<SettingsPort | null>(null);
  const asked = new Map(bundles.map(({ manifest }) => [manifest.id, manifest.permissions]));
  const link = await attempt('The socket of the programs', () =>
    openLink({
      hub,
      runtime: env.XDG_RUNTIME_DIR || tmpdir(),
      report,
      may: (app, permission) => asked.get(app)?.includes(permission) === true,
      desktop: {
        state: () => plainOf(settings.state()?.state() ?? SETTINGS),
        // The port itself checks every field.
        change: (change) => {
          if (isChange(change)) settings.state()?.change(change);
        },
        subscribe: (listener) => followSettings(settings, listener),
      },
    }),
  );
  if (link) stops.push(() => void link.close().catch((error: unknown) => report(String(error))));
  const apps = createApps({
    entries,
    ...(link ? { bundled: { bundles, link, hub } } : {}),
    compositor,
    icons,
    themes: new IconThemes(env),
    env,
    report,
    commands: here('../bin'),
    ...(session ? { activate: (id: string) => activate(session, id) } : {}),
  });
  if (system) stops.push(() => system.close());
  if (session) stops.push(() => session.close());
  stops.push(apps.stop);

  const has = async (name: string): Promise<Service | undefined> =>
    system && (await system.hasOwner(name)) ? new Service(system, name) : undefined;
  const onSystem = async <Port,>(
    name: string,
    open: (service: Service) => Promise<{ readonly port: Port; readonly stop: () => void }>,
  ): Promise<Port | null> => {
    const service = await attempt(name, () => has(name));
    return service ? start(name, () => open(service)) : null;
  };

  const wifi = await onSystem('org.freedesktop.NetworkManager', (nm) => openWifi(nm, report));
  const bluetooth = await onSystem('org.bluez', (bluez) => openBluetooth(bluez, report));
  const profiles =
    (await attempt('Power profiles', () => has('org.freedesktop.UPower.PowerProfiles'))) ??
    undefined;
  const battery = await onSystem('org.freedesktop.UPower', (upower) =>
    openBattery(upower, profiles, report),
  );
  const login = (await attempt('logind', () => has('org.freedesktop.login1'))) ?? undefined;
  const ending = login && (await attempt('logind', () => openSession(login, leave, report)));
  const display = await attempt('Backlight', () => openDisplay(login, report));
  const sound = await start('Sound', () => openSound(report));
  const clock = (): string =>
    new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const owner = (appId: string): string =>
    ownerOf(entries, {
      id: 0,
      kind: 'wayland',
      appId,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      focused: false,
      minimized: false,
      maximized: false,
      fullscreen: false,
      wantsFrame: false,
    });
  const notifications =
    session && (await start('Notifications', () => openNotices(session, owner, clock)));

  return {
    begin: (shell) => {
      const port = settingsOf(shell);
      settings.set(() => port);
      apps.keepDesktop();
      if (!session) return;
      void attempt('Settings', () => shareSettings(session, port)).then(
        (stop) => stop && stops.push(stop),
      );
    },
    stop: () => {
      for (const stop of stops.toReversed()) stop();
    },
    ports: {
      apps,
      windows: {
        ...compositor,
        content: (window) => {
          const state = compositor.state().windows.find(({ id }) => id === window);
          return createElement(ClientWindow, {
            window,
            // Under a title bar the upper corners are not round; the frame cuts the lower ones.
            radius: state?.wantsFrame === true || state?.fullscreen === true ? 0 : FRAME.radius,
            smoothing: 1,
          });
        },
      },
      wifi: wifi ?? {
        ...absent({ available: false, enabled: false, networks: [] }),
        enable: nothing,
        connect: nothing,
      },
      bluetooth: bluetooth ?? {
        ...absent({ available: false, enabled: false, devices: [] }),
        enable: nothing,
        connect: nothing,
      },
      battery: battery ?? {
        ...absent({ available: false, level: 0, charging: false, plugged: true }),
        setLowPower: nothing,
      },
      sound: sound ?? {
        ...absent({ available: false, volume: 0, muted: false, outputs: [] }),
        setVolume: nothing,
        mute: nothing,
        select: nothing,
      },
      display: display ?? { ...absent({}), setBrightness: nothing },
      // The compositor has one layout, that of the system, and cannot change it yet.
      input: { ...absent([]), select: nothing },
      notifications: notifications ?? {
        ...absent([]),
        open: nothing,
        dismiss: nothing,
        act: nothing,
      },
      session: ending ?? {
        can: ['log-out'],
        end: (how) => (how === 'log-out' ? leave() : undefined),
      },
      store: openStore(stateFile(env), report),
    },
  };
}
