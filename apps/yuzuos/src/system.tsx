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
import {
  cacheFolder,
  calendarFile,
  remindersFile,
  notesFile,
  programsFile,
  searchFile,
  userPlaces,
  accountFile,
} from './apps/folders.js';
import { openAssociations } from './apps/mime.js';
import { withTakers } from './apps/takers.js';
import { createApps } from './apps/port.js';
import { openPrograms } from './apps/programs.js';
import { openRecents } from './apps/recents.js';
import { IconThemes } from './apps/theme.js';
import { createSystemWindowsPort } from './apps/windows.js';
import { plainOf } from './host/settings.js';
import { appIdOf, FILES } from './programs/names.js';
import { createPapers } from './programs/stickies.js';
import { offerAudioContext } from './services/audio/web.js';
import { openRings } from './services/kept/rings.js';
import { openShortcutsPort } from './services/shortcuts/shell.js';
import { mediaControlOn, openRadio } from './services/bluetooth/open.js';
import { Service, systemBus } from './services/bus.js';
import { openLink as openPage } from './services/links.js';
import { openWifi } from './services/network/manager.js';
import { openNotices } from './services/notices.js';
import { openBattery } from './services/power.js';
import { openSearch } from './services/search.js';
import { openSecret } from './services/secret.js';
import { openDisplay, openSession, withRestart } from './services/session.js';
import { openLayeredConfigStore } from './services/system/config.js';
import {
  absentBattery,
  absentBluetooth,
  absentDisplay,
  absentNotifications,
  absentWifi,
  attachSessionPortals,
  makeAppOwner,
  makeBundleSearch,
  makeClockRing,
  privacyPortsOf,
} from './services/system/fallbacks.js';
import { ACCOUNTS, openPeople } from './lock/people.js';
import { createInputPort, followPointerSettings, openSessionLocker, resolveSessionPort } from './services/system/drm.js';
import { followSettings, isChange } from './services/settings.js';
import { linuxCasting } from './services/cast/providers.js';
import { openLinuxNearby } from './services/nearby/open.js';
import { openSound, unavailableSound } from './services/sound.js';
import { agentOfSession } from './services/access/polkit.js';
import { readerOn } from './services/access/voiceover.js';
import { openStore } from './services/store.js';
import { openTahoePorts } from './services/system/shortcuts-config.js';
import { readSystemAbout } from './services/system/about.js';
import { openClipboardHistory } from './services/system/clipboard.js';
import { desktopItems } from './services/system/items.js';
import { openTrash } from './services/trash.js';
import { openTexts } from './services/texts.js';
import { syncBundledLinuxFonts, writeLinuxFontconfig } from './services/fonts.js';
import { openAppMenu } from './services/appmenu/index.js';
import { keepWallpapers } from './services/system/wallpapers.js';
import { openWidgets } from './services/system/widgets.js';
import { openSystemMenus } from './services/system/menus.js';
import { openScreenMeter } from './services/screen/shell.js';
import { followToolkitThemes } from './services/toolkit/sync.js';
import { appleParts, lend } from './services/own.js';
import { openEcosystem } from './services/continuity/open.js';
import { startAppleBackgroundSync } from './services/apple/background-sync.js';
import { createDrmContentGuard } from './services/privacy/drm-guard.js';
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
  const wallpapers = keepWallpapers({
    env,
    bundled: here('../share/yuzuos/wallpapers'),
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
  const { ipc } = hub.services('shell');
  const systemMenus = openSystemMenus(ipc, compositor);
  const drmGuard = createDrmContentGuard(ipc, compositor);
  const screenMeter = openScreenMeter({ ipc, compositor, drmGuard, report });
  stops.push(systemMenus.stop, drmGuard.stop, screenMeter.stop);
  const privacyStack = await attempt('Privacy & Media FX', () =>
    openLinuxPrivacyStack({
      env,
      compositor,
      ipc,
      sessionBus: session,
      modelsDir: here('../share/yuzuos/models/media-fx'),
      programs: () => registry.state().programs,
      report,
    }),
  );
  if (privacyStack) stops.push(privacyStack.stop);
  const tahoe = openTahoePorts({
    env,
    compositor,
    drmGuard,
    onRecording: privacyStack?.setRecording,
    places,
    revealInFiles: (path) => apps.open(FILES, [path]),
    report,
  });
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
    system && (await system.ensureService(name)) ? new Service(system, name) : undefined;
  const onSystem = async <Port,>(
    name: string,
    open: (service: Service) => Promise<{ readonly port: Port; readonly stop: () => void }>,
  ): Promise<Port | null> => {
    const service = await attempt(name, () => has(name));
    return service ? start(name, () => open(service)) : null;
  };

  const wifi = await onSystem('org.freedesktop.NetworkManager', (nm) => openWifi(nm, report));
  const saver = 'org.freedesktop.UPower.PowerProfiles';
  const profiles = (await attempt('Power profiles', () => has(saver))) ?? undefined;
  const battery = await onSystem('org.freedesktop.UPower', (upower) =>
    openBattery(upower, profiles, report),
  );
  const login = (await attempt('logind', () => has('org.freedesktop.login1'))) ?? undefined;
  const ending = login && (await attempt('logind', () => openSession(login, leave, report)));
  if (system && options.nested !== true)
    await start('Polkit', () => agentOfSession(system, env, systemDialogs, report));
  const people = await start('Accounts', () =>
    openPeople({
      service: system ? new Service(system, ACCOUNTS) : undefined,
      file: accountFile(env),
      helper: here('../dist/lock/pam'),
      report,
    }),
  );
  const locker = await attempt('Session lock', () =>
    openSessionLocker({
      compositor,
      ending,
      people,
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
  const apple = appleParts();
  const bluetooth = await onSystem('org.bluez', (bluez) =>
    openRadio(bluez, { session, sound, report, airPods: apple.airPods }),
  );
  // The shell brings the wishes of the person later than the first notice may come.
  let timeLocale = (): TimeLocale => TIME_LOCALE;
  const clock = (): string => formatSystemTime(timeLocale(), new Date());
  const owner = makeAppOwner(() => registry.state().programs);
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
  const ecosystem = openEcosystem({
    root: here('..'),
    env,
    compositor,
    notices,
    report,
    openMessages: (g) =>
      void apps.open(appIdOf('messages'), g ? [`imessage://${encodeURIComponent(g)}`] : []),
  });
  stops.push(ecosystem.stop);
  const clipboard = openClipboardHistory({ compositor, env, copy: options.copy, report });
  stops.push(clipboard.stop);

  const nearby = openLinuxNearby({
    env,
    system,
    session,
    downloads: places.downloads,
    openLink: (url) => openPage(url, report),
    systemDialogs,
    report,
  });
  stops.push(
    () => void nearby.stop().catch((error: unknown) => report(`Nearby: ${String(error)}`)),
  );
  const own = {
    cast,
    sound: sound ?? unavailableSound,
    nearby: nearby.port,
    privacy: privacyStack?.privacy,
    focus: ecosystem.focus,
    continuity: ecosystem.continuity,
  };
  stops.push(lend({ ipc, ...own, apps, report }));
  const shortcuts = openShortcutsPort({
    ipc,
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
  const openFile = (path: string) => apps.open(FILES, [path]);
  const search = openSearch({
    fs: files,
    opening: recents ? remembered(opening, recents, report) : opening,
    open: apps.open,
    appOf: appIdOf,
    pathOf: (id) => registry.state().programs.find((program) => program.id === id)?.path,
    copy: options.copy,
    openLink: (url) => openPage(url, report),
    ring: makeClockRing(notices, apps.launch),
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
      makeBundleSearch(
        () => registry.state().programs,
        async (app, query, signal) => (await link?.search(app, query, signal)) ?? null,
        apps.open,
      ),
    ],
    report,
  });
  stops.push(() => void search.stop().catch((error: unknown) => report(String(error))));

  const voiceover = await readerOn({ env, session, compositor, report });
  const trash = openTrash(files, () => apps.open(FILES, ['Trash']));
  stops.push(trash.stop);

  return {
    begin: (shell) => {
      drmGuard.attachShell(shell);
      stops.push(tahoe.watchShortcuts((raw) => shell.shortcuts.reloadJson(raw)));
      search.begin(shell);
      shortcuts.begin(shell);
      const port = settingsOf(shell);
      settings.set(() => port);
      stops.push(apple.begin(port, cast));
      stops.push(
        startAppleBackgroundSync({
          env,
          settings: port,
          isAppRunning: (id) => apps.state().running.includes(id),
          report,
        }),
      );
      if (locker) stops.push(locker.follow(port, shell.ports.battery));
      stops.push(wallpapers(port));
      timeLocale = () => port.state().wishes.timeLocale;
      apps.keepDesktop();
      stops.push(followToolkitThemes({ port, compositor, env, report }));
      stops.push(followPointerSettings({ port, compositor, env }));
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
      if (session) {
        attachSessionPortals({
          session,
          port,
          compositor,
          nested: options.nested === true,
          stops,
          attempt,
        });
      }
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
      systemMenus: systemMenus.port,
      windows: windowsPort,
      wifi: wifi ?? absentWifi(),
      bluetooth: bluetooth ?? absentBluetooth(),
      nearby: nearby.port,
      battery: battery ?? absentBattery(),
      cast,
      ...(session ? { mediaControl: mediaControlOn(session, report) } : {}),
      sound: sound ?? unavailableSound,
      ...(options.displays ? { displays: options.displays } : {}),
      display: display ?? absentDisplay(),
      input: createInputPort(compositor),
      notifications: notices?.port ?? absentNotifications(),
      session: withRestart(resolveSessionPort(locker?.port, ending, compositor, leave), options.restart),
      store: openLayeredConfigStore(env, report),
      clipboard: clipboard.port,
      focus: ecosystem.focus,
      continuity: ecosystem.continuity,
      softwareUpdates: ecosystem.softwareUpdates,
      ...tahoe.ports,
      widgets: widgets.port,
      ...privacyPortsOf(privacyStack),
      items: desktopItems(files, opening, openFile, report, compositor, recents),
      trash: trash.port,
      voiceover,
    },
  };
}
