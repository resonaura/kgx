/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { createFileDialogs } from '../core/dialogs.js';
import { settingsOf, type SettingsPort } from '../core/settings.js';
import type { SearchPort } from '../core/search.js';
import type { DesktopShell } from '../core/shell.js';
import type { Wishes } from '../core/wishes.js';
import { createValue } from '../core/value.js';
import type { Secret, WallpaperHostPort } from '../programs/host.js';
import { splitLinks } from '../programs/links.js';
import { FIRST_PAGE, type SettingsPage } from '../programs/settings.js';
import { Desktop, type ScreenLayout } from '../view/desktop.js';
import { bindKeyboard, PAGE_KEYS } from './keyboard.js';
import { editorMenus, EditorSession, type EditorDisk } from '../programs/editor/index.js';
import { filesMenus, FilesSession } from '../programs/explorer/index.js';
import { mediaKindOf } from '../programs/media/types.js';
import {
  firstNotes,
  followNotes,
  NotesSession,
  notesMenus,
  openNotes,
} from '../programs/notes/index.js';
import { PhotosSession } from '../programs/photos/index.js';
import { viewerMenus, ViewerSession } from '../programs/viewer/index.js';
import {
  calculatorMenus,
  openCalculator,
  type CalculatorHost,
} from '../programs/calculator/index.js';
import { openWeather, weatherMenus } from '../programs/weather/index.js';
import {
  clockMenus,
  openClock,
  type ClockNotificationSpec,
  type ClockSession,
} from '../programs/clock/index.js';
import { fontsMenus, FontsSession, type FontsHost } from '../programs/fonts/index.js';
import { terminalMenus, TerminalSession } from '../programs/terminal/index.js';
import type { SessionEnd, StorePort } from '../core/ports.js';
import {
  calendarMenus,
  CalendarSession,
  firstCalendar,
  followCalendar,
  openCalendar,
} from '../programs/calendar/index.js';
import { watchAlarms } from '../programs/calendar/library/alarms.js';
import {
  createBrowserHostImporter,
  createVfsCalendarHost,
  createVfsEditorHost,
  createVfsFontPicker,
  createVfsMediaIO,
  createVfsNotesHost,
  createVfsWallpaperHost,
  type VfsBytes,
} from './dialogs.js';
import { createMockFiles, createMockMediaBridge } from './disk.js';
import { createPageFontsHost } from './fonts.js';
import { createDiskTrash } from './trash.js';
import { createPageClipboard } from './page.js';
import { createPageTerminal } from './shell/index.js';
import { createPrograms, withNewWindowMenu, type ProgramFiles } from './programs.js';
import { createMemoryStore, createMockSystem, type MockSystem } from './system.js';
import { WidgetManager, type WidgetsPort } from '../widgets/core/index.js';
import { DEFAULT_WIDGET_INSTANCES, registerBuiltinWidgets } from '../widgets/builtin/index.js';

/** What of the mock a search looks into. */
export interface MockParts {
  readonly notes: NotesSession;
  readonly calendar: CalendarSession;
  readonly clock: ClockSession;
  readonly editor: EditorSession;
  readonly viewer: ViewerSession;
  readonly photos: PhotosSession;
  readonly widgets: WidgetsPort;
  readonly system: MockSystem;
}

export interface MockDesktopProps {
  readonly screens: readonly ScreenLayout[];
  readonly wishes?: Partial<Wishes>;
  readonly startMs?: number;
  /** Pages that the settings show below their own. */
  readonly pages?: readonly SettingsPage[];
  /** Keeps the settings and which windows are open; they begin anew where it is left out. */
  readonly store?: StorePort;
  /** Keeps the notes; they are gone with the page where it is left out. */
  readonly notes?: StorePort;
  /** Keeps the events in the same way. */
  readonly calendar?: StorePort;
  /** Keeps how the person wants the editor. */
  readonly editor?: StorePort;
  /** Keeps the places of the weather. */
  readonly weather?: StorePort;
  /** Keeps what the calculator has counted. */
  readonly calculator?: StorePort;
  /** Keeps World Clock cities, alarms, and timers across sessions. */
  readonly clock?: StorePort;
  /** Keeps user fonts and active typography roles. */
  readonly fonts?: StorePort;
  /** Keeps placed desktop and Notification Center widgets and their per-instance configs. */
  readonly widgetsStore?: StorePort;
  /** Optional custom FontsHost (e.g., hooked into KGX WASM engine font registration). */
  readonly fontsHost?: FontsHost;
  /** Optional callback invoked when user installs a font file in the browser. */
  readonly onRegisterFontBytes?: (bytes: Uint8Array) => void;
  /** What currencies are worth; the calculator converts none where it is left out. */
  readonly rates?: CalculatorHost['rates'];
  /** Where the editor opens documents and saves them; it has only the page where it is left out. */
  readonly editorDisk?: EditorDisk;
  /** What the file manager shows; a disk in memory where it is left out. */
  readonly files?: ProgramFiles;
  /** The terminal; one whose shell knows no disk where it is left out. */
  readonly terminal?: TerminalSession;
  /** Where keys come from when the shell is not made of elements of the page. */
  readonly keyboard?: HTMLElement;
  /** Answers the search; programs are found by name where it is left out. */
  readonly search?: (shell: DesktopShell, parts: MockParts) => SearchPort;
  /** Where the settings keep the key of the assistant. */
  readonly secret?: Secret;
  /** Optional photo/folder import and Linux XDG path reporting for the Wallpaper Manager. */
  readonly wallpapers?: WallpaperHostPort;
  /** The person ends the session, which here does nothing by itself. */
  readonly onEnd?: (how: SessionEnd) => void;
  readonly onReady?: (shell: DesktopShell, system: MockSystem, parts: MockParts) => void;
}

const FIRST: Partial<Wishes> = {
  keys: PAGE_KEYS,
  dock: {
    apps: [
      'files',
      'notes',
      'calendar',
      'weather',
      'photos',
      'viewer',
      'editor',
      'clock',
      'calculator',
      'fonts',
      'terminal',
      'settings',
    ],
    tile: 48,
    magnification: 1.5,
    autoHide: false,
  },
};

/** The shell of YuzuOS itself, over a system that is not there, for any page. */
export function MockDesktop({
  screens,
  wishes,
  startMs,
  pages,
  store,
  notes,
  calendar,
  editor,
  weather,
  calculator,
  clock,
  fonts,
  widgetsStore,
  fontsHost,
  onRegisterFontBytes,
  rates,
  editorDisk,
  files: given,
  terminal,
  keyboard,
  search,
  secret,
  wallpapers,
  onEnd,
  onReady,
}: MockDesktopProps): React.ReactElement {
  const opened = React.useRef<(app: string, path?: string) => void>(() => undefined);
  const [baseFiles] = React.useState<ProgramFiles>(
    () =>
      given ?? {
        disk: createMockFiles({
          app: (app) => opened.current(app),
          file: (path) =>
            opened.current(
              /^(image|video|pdf)$/.test(mediaKindOf(path)) ? 'viewer' : 'editor',
              path,
            ),
        }),
        media: createMockMediaBridge(),
        session: new FilesSession(),
      },
  );
  const shell = React.useRef<DesktopShell>(null);
  const [trashBridge] = React.useState(() =>
    createDiskTrash(baseFiles.disk, (trashId) => {
      baseFiles.session?.visit(trashId);
      shell.current?.open('files');
    }),
  );
  const [vfsIo] = React.useState<VfsBytes>(() => {
    const fallbackMedia = baseFiles.media ?? createMockMediaBridge();
    return {
      read: (path) => (editorDisk ? editorDisk.read(path) : fallbackMedia.read(path)),
      write: async (path, bytes) => {
        if (editorDisk) {
          await editorDisk.write(path, bytes);
          return;
        }
        await fallbackMedia.write?.(path, bytes);
        const slash = path.lastIndexOf('/');
        if (slash > 0 && trashBridge.disk.execute) {
          const parentId = path.slice(0, slash);
          const name = path.slice(slash + 1);
          await trashBridge.disk
            .execute({ type: 'createFile', parentId, name }, new AbortController().signal)
            .catch(() => undefined);
        }
      },
    };
  });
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
  const unifiedMedia = React.useMemo(
    () => ({
      ...(baseFiles.media ?? createMockMediaBridge()),
      ...createVfsMediaIO(fileDialogs, vfsIo),
    }),
    [baseFiles.media, fileDialogs, vfsIo],
  );
  const files = React.useMemo<ProgramFiles>(
    () => ({ ...baseFiles, disk: trashBridge.disk, media: unifiedMedia }),
    [baseFiles, trashBridge.disk, unifiedMedia],
  );
  React.useEffect(() => () => trashBridge.stop(), [trashBridge]);
  const [session] = React.useState(
    () =>
      new NotesSession(openNotes(notes ?? createMemoryStore(), firstNotes), {
        ...createVfsNotesHost(fileDialogs, vfsIo),
        ...(editorDisk ? { disk: editorDisk } : {}),
        openInEditor: (path) => opened.current('editor', path),
      }),
  );
  const [events] = React.useState(
    () =>
      new CalendarSession(
        openCalendar(calendar ?? createMemoryStore(), firstCalendar),
        createVfsCalendarHost(fileDialogs, vfsIo),
      ),
  );
  const [texts] = React.useState(
    () =>
      new EditorSession(
        createVfsEditorHost(fileDialogs, vfsIo, editorDisk),
        editor ?? createMemoryStore(),
      ),
  );
  const [sky] = React.useState(() => openWeather(weather ?? createMemoryStore()));
  const [sums] = React.useState(() =>
    openCalculator(
      { ...createPageClipboard(), ...(rates ? { rates } : {}) },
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
            copy: (text) => createPageClipboard().copy(text),
          }),
      ),
  );
  const [pictures] = React.useState(() => new ViewerSession(unifiedMedia));
  const [photos] = React.useState(
    () =>
      new PhotosSession({
        media: unifiedMedia,
        onOpenInViewer: (path) => opened.current('viewer', path),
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
    });
    return manager;
  });
  React.useEffect(() => () => widgets.dispose(), [widgets]);
  const [page] = React.useState(() => createValue(FIRST_PAGE));
  const [parts] = React.useState(() => ({
    notes: session,
    calendar: events,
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
  const [system] = React.useState(() => {
    const made: MockSystem = createMockSystem({
      content: createPrograms(
        {
          ...parts,
          weather: sky,
          calculator: sums,
          fonts: fontsSession,
          page,
          secret,
          wallpapers: wallpaperHost,
        },
        pages,
        files,
        shells,
      ),
      menus: (app) => {
        const launch = (): void => made.ports.apps.launch(app);
        const withNewWindow = (list: readonly import('@kgx/shell').BarMenu[]) =>
          withNewWindowMenu(list, launch);
        if (app === 'terminal') return terminalMenus(shells, { newWindow: launch });
        if (app === 'fonts') return fontsMenus(fontsSession, launch);
        if (app === 'notes') return withNewWindow(notesMenus(session));
        if (app === 'calendar') return withNewWindow(calendarMenus(events));
        if (app === 'editor') return withNewWindow(editorMenus(texts));
        if (app === 'viewer') return withNewWindow(viewerMenus(pictures));
        if (app === 'weather') return withNewWindow(weatherMenus(sky));
        if (app === 'calculator') return withNewWindow(calculatorMenus(sums));
        if (app === 'clock') return withNewWindow(clockMenus(clockSession));
        return app === 'files' && files.session
          ? filesMenus(files.session, files.places ?? [], launch)
          : undefined;
      },
      trash: trashBridge.port,
      dialogs: fileDialogs,
      widgets,
      startMs,
      onOpen: (app, what) => {
        const { links, files: paths } = splitLinks(what);
        if (app === 'editor') for (const path of paths) void texts.openPath(path);
        if (app === 'viewer' && paths[0] !== undefined) void pictures.openById(paths[0]);
        if (app === 'notes') followNotes(session, links);
        if (app === 'calendar') followCalendar(events, links);
        const asked = links.findLast(({ kind }) => kind === 'page');
        if (app === 'settings' && asked) page.set(() => asked.name);
      },
      onNotifyAction: (note, action) => {
        if (note.appId === 'clock') clockSession.handleNotificationAction(note.id, action);
      },
      ...(search
        ? {
            search: (shell: DesktopShell) => search(shell, { ...parts, system: made }),
          }
        : {}),
      ...(store ? { store } : {}),
      ...(onEnd ? { onEnd } : {}),
    });
    return made;
  });
  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const end = (): void => {
      shell.current?.save();
      void session.end();
      void events.end();
      texts.keep();
      clockSession.save();
      void sums.kept.flush();
    };
    window.addEventListener('pagehide', end);
    return () => window.removeEventListener('pagehide', end);
  }, [session, events, texts, clockSession, sums]);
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
        ring: ({ title, body }) => void system.notify({ appId: 'calendar', title, body }),
      }),
    [system, events],
  );
  const [first] = React.useState(() => ({ ...FIRST, ...wishes }));
  const root = React.useRef<unknown>(null);
  React.useEffect(() => {
    const node = keyboard ?? root.current;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return undefined;
    return bindKeyboard(node, system.compositor);
  }, [system, keyboard]);
  /** Scroll bars and other parts of the browser take the look of the desktop, not of the page. */
  const [look, setLook] = React.useState<SettingsPort | null>(null);
  React.useEffect(() => {
    const node = root.current;
    if (!look || typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return;
    const paint = (): void => {
      node.style.colorScheme = look.state().wishes.dark ? 'dark' : 'light';
    };
    paint();
    return look.subscribe(paint);
  }, [look]);
  const ready = React.useRef(onReady);
  const tell = React.useCallback(
    (next: DesktopShell) => {
      shell.current = next;
      setLook(settingsOf(next));
      opened.current = (app, path) => {
        next.open(app);
        if (path === undefined) return;
        if (app === 'editor') void texts.openPath(path);
        else void pictures.openById(path);
      };
      ready.current?.(next, system, { ...parts, system });
    },
    [system, parts, texts, pictures],
  );
  return (
    <Box boxRef={root} style={{ layout: { position: 'absolute', inset: insets(0) } }}>
      <Desktop ports={system.ports} screens={screens} wishes={first} onShell={tell} />
    </Box>
  );
}
