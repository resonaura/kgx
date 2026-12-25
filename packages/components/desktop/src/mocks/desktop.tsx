/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { settingsOf, type SettingsPort } from '../core/settings.js';
import type { SearchPort } from '../core/search.js';
import type { DesktopShell } from '../core/shell.js';
import type { Wishes } from '../core/wishes.js';
import { createValue } from '../core/value.js';
import type { Secret } from '../programs/host.js';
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
import { viewerMenus, ViewerSession } from '../programs/viewer/index.js';
import {
  calculatorMenus,
  openCalculator,
  type CalculatorHost,
} from '../programs/calculator/index.js';
import { openWeather, weatherMenus } from '../programs/weather/index.js';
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
import { createMockFiles, createMockMediaBridge } from './disk.js';
import {
  createPageCalendar,
  createPageClipboard,
  createPageEditorHost,
  createPageHost,
} from './page.js';
import { createPageTerminal } from './shell/index.js';
import { createPrograms, type ProgramFiles } from './programs.js';
import { createMemoryStore, createMockSystem, type MockSystem } from './system.js';

/** What of the mock a search looks into. */
export interface MockParts {
  readonly notes: NotesSession;
  readonly calendar: CalendarSession;
  readonly editor: EditorSession;
  readonly viewer: ViewerSession;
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
  rates,
  editorDisk,
  files: given,
  terminal,
  keyboard,
  search,
  secret,
  onEnd,
  onReady,
}: MockDesktopProps): React.ReactElement {
  const [session] = React.useState(
    () => new NotesSession(openNotes(notes ?? createMemoryStore(), firstNotes), createPageHost()),
  );
  const [events] = React.useState(
    () =>
      new CalendarSession(
        openCalendar(calendar ?? createMemoryStore(), firstCalendar),
        createPageCalendar(),
      ),
  );
  const [texts] = React.useState(
    () => new EditorSession(createPageEditorHost(editorDisk), editor ?? createMemoryStore()),
  );
  const [sky] = React.useState(() => openWeather(weather ?? createMemoryStore()));
  const [sums] = React.useState(() =>
    openCalculator(
      { ...createPageClipboard(), ...(rates ? { rates } : {}) },
      calculator ?? createMemoryStore(),
    ),
  );
  const opened = React.useRef<(app: string, path?: string) => void>(() => undefined);
  const [files] = React.useState<ProgramFiles>(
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
  const [pictures] = React.useState(
    () => new ViewerSession(files.media ?? createMockMediaBridge()),
  );
  const [shells] = React.useState(() => terminal ?? new TerminalSession(createPageTerminal()));
  const [page] = React.useState(() => createValue(FIRST_PAGE));
  const [parts] = React.useState(() => ({
    notes: session,
    calendar: events,
    editor: texts,
    viewer: pictures,
  }));
  const [system] = React.useState(() => {
    const made: MockSystem = createMockSystem({
      content: createPrograms(
        { ...parts, weather: sky, calculator: sums, page, secret },
        pages,
        files,
        shells,
      ),
      menus: (app) => {
        if (app === 'terminal') {
          return terminalMenus(shells, {
            newWindow: () => made.ports.apps.launch('terminal'),
          });
        }
        if (app === 'notes') return notesMenus(session);
        if (app === 'calendar') return calendarMenus(events);
        if (app === 'editor') return editorMenus(texts);
        if (app === 'viewer') return viewerMenus(pictures);
        if (app === 'weather') return weatherMenus(sky);
        if (app === 'calculator') return calculatorMenus(sums);
        return app === 'files' && files.session
          ? filesMenus(files.session, files.places ?? [], () => made.ports.apps.launch('files'))
          : undefined;
      },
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
  const shell = React.useRef<DesktopShell>(null);
  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const end = (): void => {
      shell.current?.save();
      void session.end();
      void events.end();
      texts.keep();
      void sums.kept.flush();
    };
    window.addEventListener('pagehide', end);
    return () => window.removeEventListener('pagehide', end);
  }, [session, events, texts, sums]);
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
