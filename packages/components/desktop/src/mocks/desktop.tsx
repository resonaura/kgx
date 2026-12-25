/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import { Box } from '@kgx/ui';
import type { DesktopShell } from '../core/shell.js';
import type { Wishes } from '../core/wishes.js';
import type { SettingsPage } from '../programs/settings.js';
import { Desktop, type ScreenLayout } from '../view/desktop.js';
import { bindKeyboard, PAGE_KEYS } from './keyboard.js';
import { filesMenus } from '../programs/explorer/index.js';
import { firstNotes, NotesSession, notesMenus, openNotes } from '../programs/notes/index.js';
import { terminalMenus, TerminalSession } from '../programs/terminal/index.js';
import type { StorePort } from '../core/ports.js';
import { createPageHost } from './page.js';
import { createPageTerminal } from './shell/index.js';
import { createPrograms, type ProgramFiles } from './programs.js';
import { createMemoryStore, createMockSystem, type MockSystem } from './system.js';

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
  /** What the file manager shows; a disk in memory where it is left out. */
  readonly files?: ProgramFiles;
  /** The terminal; one whose shell knows no disk where it is left out. */
  readonly terminal?: TerminalSession;
  /** Where keys come from when the shell is not made of elements of the page. */
  readonly keyboard?: HTMLElement;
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
  files,
  terminal,
  keyboard,
  onReady,
}: MockDesktopProps): React.ReactElement {
  const [session] = React.useState(
    () => new NotesSession(openNotes(notes ?? createMemoryStore(), firstNotes), createPageHost()),
  );
  const [shells] = React.useState(() => terminal ?? new TerminalSession(createPageTerminal()));
  const [system] = React.useState(() => {
    const made: MockSystem = createMockSystem({
      content: createPrograms(session, pages, files, shells),
      menus: (app) => {
        if (app === 'terminal') {
          return terminalMenus(shells, {
            newWindow: () => made.ports.apps.launch('terminal'),
          });
        }
        if (app === 'notes') return notesMenus(session);
        return app === 'files' && files?.session
          ? filesMenus(files.session, files.places ?? [])
          : undefined;
      },
      startMs,
      ...(store ? { store } : {}),
    });
    return made;
  });
  const shell = React.useRef<DesktopShell>(null);
  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const end = (): void => {
      shell.current?.save();
      void session.end();
    };
    window.addEventListener('pagehide', end);
    return () => window.removeEventListener('pagehide', end);
  }, [session]);
  const [first] = React.useState(() => ({ ...FIRST, ...wishes }));
  const root = React.useRef<unknown>(null);
  React.useEffect(() => {
    const node = keyboard ?? root.current;
    if (typeof HTMLElement === 'undefined' || !(node instanceof HTMLElement)) return undefined;
    return bindKeyboard(node, system.compositor);
  }, [system, keyboard]);
  const ready = React.useRef(onReady);
  const tell = React.useCallback(
    (next: DesktopShell) => {
      shell.current = next;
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
