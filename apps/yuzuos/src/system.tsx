/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  createSystemDialogs,
  createValue,
  formatSystemTime,
  SETTINGS,
  settingsOf,
  TIME_LOCALE,
  type DesktopPorts,
  type DesktopShell,
  type SettingsPort,
  type TimeLocale,
} from '@kgx/desktop';
import { createAppIcons } from '@kgx/icons/node';
import { withShortcuts } from '@kgx/desktop/programs';
import { decodeWithCanvas } from '@kgx/icons/canvas';
import { DBusConnection } from '@kgx/platform-desktop';
import type { Compositor } from '@kgx/spaces';
import { remembered } from '@kgx/yuzu-files';
import { Hub, LocalFiles, openLink } from '@kgx/yuzu-host/node';
import { appInfoOf } from '@kgx/yuzu-registry';
import { dataFolders, type Env } from '@kgx/yuzu-registry/node';
import { bundles as searchBundles } from '@kgx/yuzu-search';
import {
  cacheFolder,
  calendarFile,
  remindersFile,
  notesFile,
  programsFile,
  searchFile,
  userPlaces,
} from './apps/folders.js';
import { openAssociations } from './apps/mime.js';
import { withTakers } from './apps/takers.js';
import { ownerOf, createApps, programEnv } from './apps/port.js';
import { openPrograms } from './apps/programs.js';
import { openRecents } from './apps/recents.js';
import { IconThemes } from './apps/theme.js';
import { createSystemWindowsPort } from './apps/windows.js';
import { plainOf } from './host/settings.js';
import { appIdOf, FILES } from './programs/names.js';
import { createPapers } from './programs/stickies.js';
import { tellEnvironment } from './services/environment.js';
import { offerAudioContext } from './services/audio/web.js';
import { openRings } from './services/kept/rings.js';
import { absent } from './services/absent.js';
import { openShortcutsPort } from './services/shortcuts/shell.js';
import { mediaControlOn, openRadio } from './services/bluetooth/open.js';
import { Service, systemBus } from './services/bus.js';
import { openLink as openPage } from './services/links.js';
import { lookOf } from './services/look.js';
import { openWifi } from './services/network/manager.js';
import { openNotices } from './services/notices.js';
import { openLookPortal } from './services/portal.js';
import { openBattery } from './services/power.js';
import { openSearch } from './services/search.js';
import { openSecret } from './services/secret.js';
import { openDisplay, openSession, withRestart } from './services/session.js';
import { openLayeredConfigStore } from './services/system/config.js';
import { createInputPort, openSessionLocker, resolveSessionPort } from './services/system/drm.js';
import { followSettings, isChange } from './services/settings.js';
import { linuxCasting, offerAudio } from './services/cast/providers.js';
import { openSound, unavailableSound } from './services/sound.js';
import { readerOn } from './services/access/voiceover.js';
import { openStore } from './services/store.js';
import { openTahoePorts } from './services/system/shortcuts-config.js';
import { readSystemAbout } from './services/system/about.js';
import { openClipboardHistory } from './services/system/clipboard.js';
import { openTrash } from './services/trash.js';
import { openTexts } from './services/texts.js';
import { syncBundledLinuxFonts, writeLinuxFontconfig } from './services/fonts.js';
import { openAppMenu } from './services/appmenu/index.js';
import { discoverDiskWallpapers } from './services/system/wallpapers.js';
import { openWidgets } from './services/system/widgets.js';
import { followToolkitThemes } from './services/toolkit/sync.js';
import { openLinuxPrivacyStack } from './services/privacy/index.js';

export interface SystemOptions {
  readonly compositor: Compositor;
  readonly env: Env;
  /** Where the bundles of the system are, when not where the build puts them. */
  readonly bundles?: string;
  readonly leave: () => void;
  /** Left out where nothing would start the shell again. */
  readonly restart?: (() => void) | undefined;
  /** Inside of another desktop, whose services stay with it. */
  readonly nested?: boolean;
  readonly displays?: DesktopPorts['displays'] | undefined;
  /** Puts a text into the clipboard. */
  readonly copy: (text: string) => void;
  readonly report: (message: string) => void;
}

export interface System {
  readonly ports: DesktopPorts;
  /** Once there is a shell: its settings for its programs, and the program of the desktop. */
  readonly begin: (shell: DesktopShell) => void;
  readonly stop: () => void;
}

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const nothing = (): void => undefined;

/** The ports of a Linux system. A service that is missing leaves the others alone. */
export async function openSystem(options: SystemOptions): Promise<System> {
  const { compositor, env, leave, report, bundles = here('../dist/programs') } = options;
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

  const icons = createAppIcons({
    cacheRoot: `${cacheFolder(env)}/icons`,
    decode: decodeWithCanvas,
  });
  stops.push(() => void icons.dispose().catch((error: unknown) => report(String(error))));
  const system = await attempt('System bus', systemBus);
  const session = await attempt('Session bus', () => DBusConnection.session({ ...env }));
  const [data] = dataFolders(env);
  const places = await userPlaces(env, env.HOME ?? homedir());
  const bundledWallpapers = here('../share/yuzuos/wallpapers');
  discoverDiskWallpapers({
    env,
    bundled: bundledWallpapers,
    ...(places.pictures ? { pictures: places.pictures } : {}),
    report,
  });
  const files = new LocalFiles({
    home: env.HOME ?? homedir(),
    ...(data === undefined ? {} : { data }),
    places,
    report,
  });
  const registry = await openPrograms({
    env,
    bundles,
    system,
    trash: async (path) => void (await files.trash(path)),
    report,
  });
  stops.push(() => void registry.close());
  for (const { path, reason } of registry.state().broken) report(`${path}: ${reason}`);
  if (!registry.state().programs.some(({ manifest }) => manifest !== undefined))
    report('There are no bundles: `pnpm build:programs` makes them.');
  const systemDialogs = createSystemDialogs();
  const hub = new Hub({
    texts: openTexts(openStore(programsFile(env), report), report),
    apps: registry.state().programs.map(appInfoOf),
    launch: (id, files) => apps.open(id, files),
    remove: (id) => apps.remove?.(id),
    presentDialog: (appId, request) => systemDialogs.present({ ...request, appId }),
  });
  stops.push(() => hub.dispose());
  const widgets = openWidgets({ env, bundles, hub, registry, report });
  stops.push(widgets.stop);
  const reveal = (p: string) => apps.open(FILES, [p]);
  const tahoe = openTahoePorts({ env, compositor, places, revealInFiles: reveal, report });
  // Before there is a shell there is nothing to tell, and its programs do not run yet.
  const settings = createValue<SettingsPort | null>(null);
  const asks = (app: string): readonly string[] =>
    registry.state().programs.find(({ id }) => id === app)?.manifest?.permissions ?? [];
  const secret = openSecret();
  const link = await attempt('The socket of the programs', () =>
    openLink({
      hub,
      runtime: env.XDG_RUNTIME_DIR || tmpdir(),
      report,
      may: (app, permission) => asks(app).includes(permission),
      desktop: {
        state: () => plainOf(settings.state()?.state() ?? SETTINGS),
        // The port itself checks every field.
        change: (change) => {
          if (isChange(change)) settings.state()?.change(change);
        },
        keepKey: secret.set,
        subscribe: (listener) => followSettings(settings, listener),
      },
    }),
  );
  if (link) stops.push(() => void link.close().catch((error: unknown) => report(String(error))));
  const appMenu =
    session &&
    (await attempt('Application menus', () => openAppMenu({ bus: session, compositor, report })));
  if (appMenu) stops.push(appMenu.stop);
  const privacyStack = await attempt('Privacy & Media FX', () =>
    openLinuxPrivacyStack({
      env,
      compositor,
      sessionBus: session,
      modelsDir: here('../share/yuzuos/models/media-fx'),
      resolveAppName: (id) => registry.state().programs.find((p) => p.id === id)?.name ?? id,
      report,
    }),
  );
  if (privacyStack) stops.push(privacyStack.stop);
  const apps = createApps({
    registry,
    ...(link ? { bundled: { link, hub } } : {}),
    ...(appMenu ? { appMenu } : {}),
    ...(privacyStack ? { sandboxPolicy: privacyStack.privacy } : {}),
    compositor,
    icons,
    themes: new IconThemes(env),
    env,
    report,
    commands: here('../bin'),
    programs: bundles,
  });
  for (const bus of [system, session]) if (bus) stops.push(() => bus.close());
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
  const profiles =
    (await attempt('Power profiles', () => has('org.freedesktop.UPower.PowerProfiles'))) ??
    undefined;
  const battery = await onSystem('org.freedesktop.UPower', (upower) =>
    openBattery(upower, profiles, report),
  );
  const login = (await attempt('logind', () => has('org.freedesktop.login1'))) ?? undefined;
  const ending = login && (await attempt('logind', () => openSession(login, leave, report)));
  const locker = await attempt('Session lock', () =>
    openSessionLocker({
      compositor,
      ending,
      accounts: system ? new Service(system, 'org.freedesktop.Accounts') : undefined,
      envWayland: env.WAYLAND_DISPLAY,
      nested: options.nested,
      report,
    }),
  );
  if (locker) stops.push(locker.stop);
  const display = await attempt('Backlight', () => openDisplay(login, report));
  offerAudioContext(report);
  const sound = await start('Sound', () => openSound(report));
  const cast = linuxCasting(sound ?? unavailableSound, report, compositor);
  if (cast)
    stops.push(offerAudio(hub.services('shell').ipc, cast, sound ?? unavailableSound, report));
  const bluetooth = await onSystem('org.bluez', (bluez) =>
    openRadio(bluez, { session, sound, report }),
  );
  // The shell brings the wishes of the person later than the first notice may come.
  let timeLocale = (): TimeLocale => TIME_LOCALE;
  const clock = (): string => formatSystemTime(timeLocale(), new Date());
  const owner = (appId: string | undefined): string =>
    ownerOf(registry.state().programs, {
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
  const windowsPort = createSystemWindowsPort({
    compositor,
    programs: () => registry.state().programs,
    owner,
    ownerOf: apps.ownerOf,
    papers: createPapers(hub.services('shell').ipc),
  });
  const notices =
    session && (await attempt('Notifications', () => openNotices(session, owner, clock)));
  if (notices) stops.push(notices.stop);
  const clipboard = openClipboardHistory({ compositor, env, copy: options.copy, report });
  stops.push(clipboard.stop);

  const shortcuts = openShortcutsPort({
    ipc: hub.services('shell').ipc,
    env,
    apps,
    dialogs: systemDialogs,
    clipboard: {
      read: () => compositor.state().clipboard?.text ?? null,
      write: options.copy,
    },
    report,
  });
  stops.push(shortcuts.stop);

  const kept = (name: string) => openStore(searchFile(env, name), report);
  const opening = openAssociations({
    env,
    apps: () => registry.state().programs.map(appInfoOf),
    launch: async (id, opened) => apps.open(id, opened),
  });
  const recents =
    data === undefined ? null : await attempt('Recents', () => openRecents(data, report));
  if (recents) stops.push(recents.close);
  const search = openSearch({
    fs: files,
    opening: recents ? remembered(opening, recents, report) : opening,
    open: apps.open,
    appOf: appIdOf,
    pathOf: (id) => registry.state().programs.find((program) => program.id === id)?.path,
    copy: options.copy,
    openLink: (url) => openPage(url, report),
    ring: ({ title }) =>
      notices?.tell({
        appId: appIdOf('clock'),
        appName: 'Clock',
        title,
        body: 'The time is up.',
        open: () => apps.launch(appIdOf('clock')),
      }),
    secret,
    files: {
      notes: notesFile(env),
      calendar: calendarFile(env),
      reminders: remindersFile(env),
      index: `${cacheFolder(env)}/files.db`,
    },
    stores: {
      habits: kept('habits.json'),
      timers: kept('timers.json'),
      rates: kept('rates.json'),
    },
    more: [
      searchBundles({
        programs: () =>
          registry
            .state()
            .programs.flatMap(({ id, name, manifest }) =>
              manifest && manifest.search.length > 0 ? [{ id, name, words: manifest.search }] : [],
            ),
        ask: async (app, query, signal) => (await link?.search(app, query, signal)) ?? null,
        open: apps.open,
      }),
    ],
    report,
  });
  stops.push(() => void search.stop().catch((error: unknown) => report(String(error))));

  const voiceover = await readerOn({ env, session, compositor, report });
  const trash = openTrash(files, () => apps.open(FILES, ['Trash']));
  stops.push(trash.stop);

  return {
    begin: (shell) => {
      stops.push(tahoe.watchShortcuts((raw) => shell.shortcuts.reloadJson(raw)));
      search.begin(shell);
      shortcuts.begin(shell);
      const port = settingsOf(shell);
      settings.set(() => port);
      if (locker) stops.push(locker.follow(port, shell.ports.battery));
      let seenFolders = port.state().wishes.wallpaperFolders;
      const refreshFolders = (): void => {
        const next = port.state().wishes.wallpaperFolders;
        if (next === seenFolders) return;
        seenFolders = next;
        discoverDiskWallpapers({
          env,
          bundled: bundledWallpapers,
          ...(places.pictures ? { pictures: places.pictures } : {}),
          extra: next,
          report,
        });
      };
      if (seenFolders.length > 0) {
        discoverDiskWallpapers({
          env,
          bundled: bundledWallpapers,
          ...(places.pictures ? { pictures: places.pictures } : {}),
          extra: seenFolders,
          report,
        });
      }
      stops.push(port.subscribe(refreshFolders));
      timeLocale = () => port.state().wishes.timeLocale;
      apps.keepDesktop();
      stops.push(followToolkitThemes({ port, compositor, env, report }));
      // Sync bundled YuzuOS multi-script + Fluent Emoji fonts into Linux fontconfig on boot.
      void syncBundledLinuxFonts(here('../assets/fonts'), env, report)
        .then(() => writeLinuxFontconfig(port.state().wishes.fonts, env, report))
        .catch((error: unknown) => report(`fonts: ${String(error)}`));
      if (notices)
        stops.push(
          openRings({
            env,
            tell: notices.tell,
            open: apps.open,
            wait: apps.wait,
            report,
            system: () => port.state().wishes.timeLocale,
          }),
        );
      if (!session) return;
      void attempt('The look for other programs', () =>
        openLookPortal({
          bus: session,
          state: () => lookOf(port.state().wishes),
          subscribe: port.subscribe,
        }),
      ).then((stop) => stop && stops.push(stop));
      if (options.nested === true) return;
      // The socket may open after the shell is drawn.
      const tell = (): void => {
        const { socket, display } = compositor.state();
        if (socket === undefined) return;
        leaveSocket();
        void attempt('The environment of services', () =>
          tellEnvironment(session, programEnv({}, socket, display)),
        );
      };
      const leaveSocket = compositor.subscribe(tell);
      stops.push(leaveSocket);
      tell();
    },
    stop: () => {
      for (const stop of stops.toReversed()) stop();
    },
    ports: {
      about: readSystemAbout(env),
      apps: withShortcuts(withTakers(apps, opening), shortcuts.port),
      shortcuts: shortcuts.port,
      search: search.port,
      systemDialogs,
      windows: windowsPort,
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
      cast,
      ...(session ? { mediaControl: mediaControlOn(session, report) } : {}),
      sound: sound ?? unavailableSound,
      ...(options.displays ? { displays: options.displays } : {}),
      display: display ?? { ...absent({}), setBrightness: nothing },
      input: createInputPort(compositor),
      notifications: notices?.port ?? {
        ...absent([]),
        open: nothing,
        dismiss: nothing,
        act: nothing,
      },
      session: withRestart(
        resolveSessionPort(locker?.port, ending, compositor, leave),
        options.restart,
      ),
      store: openLayeredConfigStore(env, report),
      clipboard: clipboard.port,
      ...tahoe.ports,
      widgets: widgets.port,
      ...(privacyStack
        ? {
            privacy: privacyStack.privacy,
            mediaPrivacy: privacyStack.mediaPrivacy,
            audioFx: privacyStack.audioFx,
            cameraFx: privacyStack.cameraFx,
          }
        : {}),
      trash: trash.port,
      voiceover,
    },
  };
}
