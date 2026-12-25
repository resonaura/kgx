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
import { filesMenus } from '../programs/explorer/index.js';
import {
  firstNotes,
  followNotes,
  NotesSession,
  notesMenus,
  openNotes,
} from '../programs/notes/index.js';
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
import { createPageCalendar, createPageHost } from './page.js';
import { createPageTerminal } from './shell/index.js';
import { createPrograms, type ProgramFiles } from './programs.js';
import { createMemoryStore, createMockSystem, type MockSystem } from './system.js';

/** What of the mock a search looks into. */
export interface MockParts {
  readonly notes: NotesSession;
  readonly calendar: CalendarSession;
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
  readonly onReady?: (shell: DesktopShell, system: MockSystem, notes: NotesSession) => void;
}

const FIRST: Partial<Wishes> = {
  keys: PAGE_KEYS,
  dock: {
    apps: ['files', 'notes', 'calendar', 'photos', 'clock', 'calculator', 'terminal', 'settings'],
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
  files,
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
  const [shells] = React.useState(() => terminal ?? new TerminalSession(createPageTerminal()));
  const [page] = React.useState(() => createValue(FIRST_PAGE));
  const [system] = React.useState(() => {
    const made: MockSystem = createMockSystem({
      content: createPrograms(
        { notes: session, calendar: events, page, secret },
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
        return app === 'files' && files?.session
          ? filesMenus(files.session, files.places ?? [], () => made.ports.apps.launch('files'))
          : undefined;
      },
      startMs,
      onOpen: (app, what) => {
        const { links } = splitLinks(what);
        if (app === 'notes') followNotes(session, links);
        if (app === 'calendar') followCalendar(events, links);
        const asked = links.findLast(({ kind }) => kind === 'page');
        if (app === 'settings' && asked) page.set(() => asked.name);
      },
      ...(search
        ? {
            search: (shell: DesktopShell) =>
              search(shell, { notes: session, calendar: events, system: made }),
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
    };
    window.addEventListener('pagehide', end);
    return () => window.removeEventListener('pagehide', end);
  }, [session, events]);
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
      ready.current?.(next, system, session);
    },
    [system, session],
  );
  return (
    <Box boxRef={root} style={{ layout: { position: 'absolute', inset: insets(0) } }}>
      <Desktop ports={system.ports} screens={screens} wishes={first} onShell={tell} />
    </Box>
  );
}
