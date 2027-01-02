/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { createFileDialogs } from '../core/dialogs.js';
import { settingsOf } from '../core/settings.js';
import type { SearchPort } from '../core/search.js';
import type { DesktopShell } from '../core/shell.js';
import type { Wishes } from '../core/wishes.js';
import { createValue } from '../core/value.js';
import type { Secret, WallpaperHostPort } from '../programs/host.js';
import { splitLinks } from '../programs/links.js';
import { FIRST_PAGE, type SettingsPage } from '../programs/settings.js';
import { Desktop } from '../view/desktop.js';
import type { ScreenLayout } from '../system/edge.js';
import { useDesktopBindings } from './bindings.js';
import { initialDemoWishes } from './first.js';
import { followBattery, NO_BATTERY } from './battery.js';
import { createPageMonitor } from './monitor.js';
import { EditorSession, type EditorDisk } from '../programs/editor/index.js';
import { EMPTY_NOTES, firstNotes, NotesSession, openNotes } from '../programs/notes/index.js';
import { PhotosSession } from '../programs/photos/index.js';
import { ViewerSession } from '../programs/viewer/index.js';
import { openCalculator, type CalculatorHost } from '../programs/calculator/index.js';
import { openWeather } from '../programs/weather/index.js';
import { openPageLocator } from './guests/apple.js';
import {
  openClock,
  type ClockNotificationSpec,
  type ClockSession,
} from '../programs/clock/index.js';
import { FontsSession, type FontsHost } from '../programs/fonts/index.js';
import { TerminalSession } from '../programs/terminal/index.js';
import type { DisplaysPort, SessionEnd, StorePort } from '../core/ports.js';
import {
  CalendarSession,
  EMPTY_CALENDAR,
  firstCalendar,
  openCalendar,
} from '../programs/calendar/index.js';
import { TIME_LOCALE } from '../locale/state.js';
import { watchAlarms } from '../programs/calendar/library/alarms.js';
import {
  createBrowserHostImporter,
  createVfsCalendarHost,
  createVfsEditorHost,
  createVfsFontPicker,
  createVfsMediaIO,
  createVfsNotesHost,
  createVfsWallpaperHost,
} from './dialogs.js';
import { bytesOf } from './bytes.js';
import { createMockMediaBridge } from './disk.js';
import { browserItems } from './guests/items.js';
import { createOwnFiles } from './files.js';
import { createPageFontsHost } from './fonts.js';
import { createDiskTrash } from './trash.js';
import { createPageClipboard, createPageStoreIfAny, libraryHost, savedLocale } from './page.js';
import { joinShortcuts } from '../programs/shortcuts/index.js';
import { createPageTerminal } from './shell/index.js';
import { createGuardedPrograms, type NativeStandHooks } from './guarded.js';
import { Guests } from './guests.js';
import { createPagePrinting } from './guests/print.js';
import { openIn } from './opening.js';
import { resolveProgramMenus, type ProgramFiles } from './programs.js';
import { createMemoryStore, createMockSystem, type MockSystem } from './system.js';
import { WidgetManager, type WidgetsPort } from '../widgets/core/index.js';
import { createMockCaptureBackend } from './capture-vfs.js';
import { DEFAULT_WIDGET_INSTANCES, registerBuiltinWidgets } from '../widgets/builtin/index.js';
import { createBrowserPrivacyStack } from '../privacy/browser/stack.js';

/** What of the mock a search looks into. */
export interface MockParts {
  readonly notes: NotesSession;
  readonly calendar: CalendarSession;
  readonly clock: ClockSession;
  readonly editor: EditorSession;
  readonly viewer: ViewerSession;
  readonly photos: PhotosSession;
  readonly widgets: WidgetsPort;
  readonly guests: Guests;
  readonly system: MockSystem;
}

export interface MockDesktopProps {
  readonly webLock?: import('../lock/controller.js').LockScreenController;
  readonly screens: readonly ScreenLayout[];
  readonly wishes?: Partial<Wishes>;
  readonly startMs?: number;
  /** The computer is on the network by cable, and not only by radio. */
  readonly cable?: boolean;
  readonly displays?: DisplaysPort;
  readonly pages?: readonly SettingsPage[];
  readonly store?: StorePort;
  readonly notes?: StorePort;
  readonly calendar?: StorePort;
  readonly editor?: StorePort;
  readonly weather?: StorePort;
  readonly calculator?: StorePort;
  readonly clock?: StorePort;
  readonly monitor?: StorePort;
  readonly fonts?: StorePort;
  readonly widgetsStore?: StorePort;
  readonly shortcutsStore?: StorePort;
  readonly captureStore?: StorePort;
  readonly controlsStore?: StorePort;
  /** A place of this name for a program that keeps a text; without it they forget. */
  readonly keep?: (name: string) => StorePort;
  readonly fontsHost?: FontsHost;
  readonly onRegisterFontBytes?: (bytes: Uint8Array) => void;
  readonly rates?: CalculatorHost['rates'];
  readonly editorDisk?: EditorDisk;
  readonly files?: ProgramFiles;
  readonly terminal?: TerminalSession;
  readonly keyboard?: HTMLElement;
  readonly search?: (shell: DesktopShell, parts: MockParts) => SearchPort;
  readonly secret?: Secret;
  readonly wallpapers?: WallpaperHostPort;
  readonly nativeHost?: NativeStandHooks;
  readonly onEnd?: (how: SessionEnd) => void;
  readonly onReady?: (shell: DesktopShell, system: MockSystem, parts: MockParts) => void;
}

/** The shell of YuzuOS itself, over a system that is not there, for any page. */
export function MockDesktop(props: MockDesktopProps): React.ReactElement {
  const { webLock, screens, wishes, startMs, cable, displays, pages, store, keep, onEnd, onReady } =
    props;
  const { notes, calendar, editor, weather, calculator, clock, monitor, fonts } = props;
  const { widgetsStore, shortcutsStore, captureStore, controlsStore, fontsHost, rates } = props;
  const { onRegisterFontBytes, editorDisk, files: given, terminal, keyboard, search } = props;
  const { secret, wallpapers, nativeHost } = props;
  const opened = React.useRef<(app: string, path?: string) => void>(() => undefined);
  const [baseFiles] = React.useState<ProgramFiles>(
    () => given ?? createOwnFiles((app, path) => opened.current(app, path)),
  );
  const shell = React.useRef<DesktopShell>(null);
  const [trashBridge] = React.useState(() =>
    createDiskTrash(baseFiles.disk, (trashId) => {
      baseFiles.session?.visit(trashId);
      shell.current?.open('files');
    }),
  );
  const [vfsIo] = React.useState(() =>
    bytesOf(editorDisk, baseFiles.media ?? createMockMediaBridge(), trashBridge.disk),
  );
  const [fileDialogs] = React.useState(() => {
    const home =
      editorDisk?.places.find((p) => p.id === 'home')?.path ??
      baseFiles.places?.flatMap(({ items }) => items).find(({ label }) => label === 'Home')?.id ??
      trashBridge.disk.rootId;
    return createFileDialogs({
      disk: trashBridge.disk,
      ...(baseFiles.media ? { media: baseFiles.media } : {}),
      ...(baseFiles.places ? { places: baseFiles.places } : {}),
      ...(baseFiles.volumes ? { volumes: baseFiles.volumes } : {}),
      home,
      importToDirectory: createBrowserHostImporter(vfsIo),
    });
  });
  const shows = React.useRef<ViewerSession>(null);
  const [printing] = React.useState(() =>
    createPagePrinting({
      keep,
      dialogs: fileDialogs,
      io: vfsIo,
      region: () => (shell.current?.state().wishes.timeLocale ?? savedLocale(store)).region,
      shell: () => shell.current,
      show: async (name, bytes) => shows.current?.openImported([{ name, bytes }]),
    }),
  );
  const unifiedMedia = React.useMemo(
    () => ({
      ...(baseFiles.media ?? createMockMediaBridge()),
      ...createVfsMediaIO(fileDialogs, vfsIo, printing),
    }),
    [baseFiles.media, fileDialogs, vfsIo, printing],
  );
  const files = React.useMemo<ProgramFiles>(
    () => ({ ...baseFiles, disk: trashBridge.disk, media: unifiedMedia }),
    [baseFiles, trashBridge.disk, unifiedMedia],
  );
  React.useEffect(() => () => trashBridge.stop(), [trashBridge]);
  const cleanStart = nativeHost?.cleanStart === true;
  const [session] = React.useState(
    () =>
      new NotesSession(
        openNotes(notes ?? createMemoryStore(), cleanStart ? () => EMPTY_NOTES : firstNotes),
        {
          ...createVfsNotesHost(fileDialogs, vfsIo, printing),
          ...(editorDisk ? { disk: editorDisk } : {}),
          openInEditor: (path) => opened.current('editor', path),
        },
      ),
  );
  const [events] = React.useState(
    () =>
      new CalendarSession(
        openCalendar(
          calendar ?? createMemoryStore(),
          cleanStart ? () => EMPTY_CALENDAR : firstCalendar,
        ),
        {
          ...createVfsCalendarHost(fileDialogs, vfsIo, () => shell.current),
          accountsStore: createPageStoreIfAny('yuzu.calendar.accounts.v1'),
        },
      ),
  );
  const [texts] = React.useState(
    () =>
      new EditorSession(
        createVfsEditorHost(fileDialogs, vfsIo, editorDisk, printing),
        editor ?? createMemoryStore(),
      ),
  );
  const [sky] = React.useState(() => openWeather(weather ?? createMemoryStore()));
  const [sums] = React.useState(() =>
    openCalculator(
      { ...(nativeHost?.clipboard ?? createPageClipboard()), ...(rates ? { rates } : {}) },
      calculator ?? createMemoryStore(),
    ),
  );
  const [fontsSession] = React.useState(
    () =>
      new FontsSession(
        fontsHost ??
          createPageFontsHost({
            store: fonts,
            onRolesChange: (roles) => shell.current?.wish({ fonts: roles }),
            onRegisterBytes: onRegisterFontBytes,
            pickFiles: createVfsFontPicker(fileDialogs, vfsIo),
            copy: (text) => (nativeHost?.clipboard ?? createPageClipboard()).copy(text),
          }),
      ),
  );
  const { filters: own } = printing.host;
  const [pictures] = React.useState(
    () => new ViewerSession(unifiedMedia, createPageStoreIfAny('yuzu.viewer.signatures.v1'), own),
  );
  shows.current = pictures;
  const [photos] = React.useState(
    () =>
      new PhotosSession({
        media: unifiedMedia,
        onOpenInViewer: (path) => opened.current('viewer', path),
        ...libraryHost(webLock),
      }),
  );
  const [shells] = React.useState(() => terminal ?? new TerminalSession(createPageTerminal()));
  const clockNotify = React.useRef<(spec: ClockNotificationSpec) => string | undefined>(
    () => undefined,
  );
  const widgetsRef = React.useRef<WidgetManager | null>(null);
  const [clockSession] = React.useState(() =>
    openClock(clock ?? createMemoryStore(), {
      notify: (spec) => clockNotify.current(spec),
      onCitiesChange: () => widgetsRef.current?.reloadTimelines('com.kazumigx.yuzuos.clock.world'),
    }),
  );
  const [machine] = React.useState(() =>
    createPageMonitor(monitor, webLock, nativeHost?.monitorBackend),
  );
  const [widgets] = React.useState(() => {
    const manager = new WidgetManager({
      ...(widgetsStore ? { store: widgetsStore } : {}),
      initial: DEFAULT_WIDGET_INSTANCES,
    });
    widgetsRef.current = manager;
    registerBuiltinWidgets(manager, {
      notes: session,
      weather: sky,
      calendar: events,
      clock: clockSession,
      monitor: machine.session,
    });
    return manager;
  });
  React.useEffect(() => () => widgets.dispose(), [widgets]);
  const [page] = React.useState(() => createValue(FIRST_PAGE));
  const [privacyStack] = React.useState(() =>
    createBrowserPrivacyStack({
      onOpenCategoryInSettings: () => page.set(() => 'Privacy'),
    }),
  );
  React.useEffect(() => () => privacyStack.dispose(), [privacyStack]);
  const [guests] = React.useState(() => {
    const made = new Guests({
      keep: keep ?? createMemoryStore,
      dialogs: fileDialogs,
      io: vfsIo,
      calendar: events,
      notes: session,
      printing,
      locale: () => shell.current?.state().wishes.timeLocale ?? savedLocale(store),
      shell: () => shell.current,
      ...(shells.port.run ? { command: shells.port.run } : {}),
      ...(baseFiles.storage ? { storage: baseFiles.storage } : {}),
    });
    for (const widget of made.widgets) widgets.register(widget);
    return made;
  });
  const [parts] = React.useState(() => ({
    notes: session,
    calendar: events,
    guests,
    clock: clockSession,
    editor: texts,
    viewer: pictures,
    photos,
    widgets,
  }));
  const [wallpaperHost] = React.useState<WallpaperHostPort>(() => {
    const vfs = createVfsWallpaperHost(
      fileDialogs,
      vfsIo,
      wallpapers?.searchPaths ? { searchPaths: wallpapers.searchPaths } : undefined,
    );
    return {
      ...vfs,
      ...(wallpapers?.pickPhotos ? { pickPhotos: wallpapers.pickPhotos } : {}),
      ...(wallpapers?.pickFolder ? { pickFolder: wallpapers.pickFolder } : {}),
    };
  });
  const [ownPower] = React.useState(() => createValue(NO_BATTERY));
  const power = nativeHost?.battery ?? ownPower;
  const [locatorSession] = React.useState(() => openPageLocator());
  React.useEffect(() => () => locatorSession.dispose(), [locatorSession]);
  React.useEffect(
    () => (nativeHost?.battery ? undefined : followBattery(ownPower)),
    [nativeHost?.battery, ownPower],
  );
  const [system] = React.useState(() => {
    const made: MockSystem = createMockSystem({
      content: createGuardedPrograms(
        guests,
        {
          ...parts,
          weather: sky,
          locator: locatorSession,
          calculator: sums,
          fonts: fontsSession,
          monitor: machine,
          page,
          secret,
          wallpapers: wallpaperHost,
        },
        [...(pages ?? []), ...guests.pages],
        { ...files, over: guests.over },
        shells,
        nativeHost?.hotPrograms,
        cleanStart,
      ),
      menus: (app) => {
        const guest = guests.of(app);
        if (guest) return guest.menus();
        return resolveProgramMenus(app, () => made.ports.apps.launch(app), {
          notes: session,
          calendar: events,
          editor: texts,
          viewer: pictures,
          photos,
          weather: sky,
          locator: locatorSession,
          calculator: sums,
          clock: clockSession,
          fonts: fontsSession,
          monitor: machine,
          terminal: shells,
          files,
          cleanStart,
        });
      },
      trash: trashBridge.port,
      dialogs: fileDialogs,
      widgets,
      privacy: privacyStack.privacy,
      mediaPrivacy: privacyStack.mediaPrivacy,
      audioFx: privacyStack.audioFx,
      cameraFx: privacyStack.cameraFx,
      ...(shortcutsStore ? { shortcutsStore } : {}),
      ...(captureStore ? { captureStore } : {}),
      ...(controlsStore ? { controlsStore } : {}),
      captureBackend: createMockCaptureBackend({
        vfsIo,
        fileDialogs,
        homePath: editorDisk?.places.find((p) => p.id === 'home')?.path ?? '/home/yuzu',
        ...(baseFiles.session ? { filesSession: baseFiles.session } : {}),
        getShell: () => shell.current,
      }),
      liveIcons: machine.icons,
      battery: power,
      cable,
      displays,
      startMs,
      launch: (app) => {
        const own = guests.of(app)?.launch;
        own?.();
        return own !== undefined;
      },
      onOpen: (app, what) => {
        openIn(
          { texts, pictures, notes: session, calendar: events, clock: clockSession, machine, page },
          app,
          what,
        );
        const { links, files: paths } = splitLinks(what);
        guests.of(app)?.open?.(links, paths);
      },
      onNotifyAction: (note, action) => {
        if (note.appId === 'clock') clockSession.handleNotificationAction(note.id, action);
        else guests.of(note.appId)?.act?.(note, action);
      },
      ...(search
        ? {
            search: (shell: DesktopShell) => search(shell, { ...parts, system: made }),
          }
        : {}),
      ...(store ? { store } : {}),
      ...(onEnd ? { onEnd } : {}),
    });
    machine.join(made);
    const items = browserItems(files, () => shell.current?.open('files'));
    const ports = { ...made.ports, items, voiceover: guests.voiceover };
    return { ...made, ports: joinShortcuts(ports, guests.shortcuts) };
  });
  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const end = (): void => {
      shell.current?.save();
      guests.end();
      void session.end();
      void events.end();
      texts.keep();
      clockSession.save();
      void sums.kept.flush();
      void machine.session.kept.flush();
    };
    window.addEventListener('pagehide', end);
    return () => window.removeEventListener('pagehide', end);
  }, [session, events, texts, clockSession, sums, machine, guests]);
  React.useEffect(() => {
    clockNotify.current = (spec) =>
      system.notify({
        appId: 'clock',
        title: spec.title,
        body: spec.body,
        actions: spec.actions,
      });
    return clockSession.start();
  }, [system, clockSession]);
  React.useEffect(
    () =>
      watchAlarms({
        events: () => events.store.state().events,
        system: () => shell.current?.state().wishes.timeLocale ?? TIME_LOCALE,
        ring: ({ title, body }) => void system.notify({ appId: 'calendar', title, body }),
      }),
    [system, events],
  );
  React.useEffect(() => guests.start(system), [guests, system]);
  const [first] = React.useState(() => initialDemoWishes(wishes));
  const { root, setLook } = useDesktopBindings(
    system,
    { clock: parts.clock, locator: locatorSession },
    keyboard,
    webLock,
  );
  const ready = React.useRef(onReady);
  const tell = React.useCallback(
    (next: DesktopShell) => {
      shell.current = next;
      setLook(settingsOf(next));
      opened.current = (app, path) => {
        next.open(app);
        if (path === undefined) return;
        if (app === 'editor') void texts.openPath(path);
        else void pictures.openFiles([path]);
      };
      ready.current?.(next, system, { ...parts, system });
    },
    [system, parts, texts, pictures],
  );
  return (
    <Box boxRef={root} style={{ layout: { position: 'absolute', inset: insets(0) } }}>
      <Desktop
        webLock={webLock}
        ports={system.ports}
        screens={screens}
        wishes={first}
        onShell={tell}
      />
    </Box>
  );
}
