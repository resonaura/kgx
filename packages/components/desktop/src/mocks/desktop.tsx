/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import { Box } from '@kgx/ui';
import type { DesktopShell } from '../core/shell.js';
import type { Wishes } from '../core/wishes.js';
import type { SettingsPage } from '../programs/settings.js';
import { Desktop, type ScreenLayout } from '../view/desktop.js';
import { bindKeyboard, PAGE_KEYS } from './keyboard.js';
import { editorMenus, EditorSession, type EditorDisk } from '../programs/editor/index.js';
import { mediaKindOf, type MediaEntry } from '../programs/media/types.js';
import { firstNotes, NotesSession, notesMenus, openNotes } from '../programs/notes/index.js';
import { viewerMenus, ViewerSession } from '../programs/viewer/index.js';
import { openWeather } from '../programs/weather/index.js';
import type { StorePort } from '../core/ports.js';
import { createMockFiles, createMockMediaBridge } from './disk.js';
import { createPageEditorHost, createPageHost } from './page.js';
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
  /** Keeps Editor preferences. */
  readonly editor?: StorePort;
  /** Keeps Weather saved locations and temperature unit. */
  readonly weather?: StorePort;
  /** Optional disk exposed to Editor for browsing and saving documents. */
  readonly editorDisk?: EditorDisk;
  /** Called once Editor's session is ready (e.g. so Files can open documents in Editor). */
  readonly onEditorReady?: (session: EditorSession) => void;
  /** Called once Viewer's session is ready (e.g. so Files can open images, videos & PDFs in Viewer). */
  readonly onViewerReady?: (session: ViewerSession) => void;
  /** What the file manager shows; a disk in memory where it is left out. */
  readonly files?: ProgramFiles;
  /** Where keys come from when the shell is not made of elements of the page. */
  readonly keyboard?: HTMLElement;
  readonly onReady?: (shell: DesktopShell, system: MockSystem) => void;
}

const FIRST: Partial<Wishes> = {
  keys: PAGE_KEYS,
  dock: {
    apps: [
      'files',
      'viewer',
      'editor',
      'notes',
      'weather',
      'calendar',
      'photos',
      'clock',
      'calculator',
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
  editor,
  weather,
  editorDisk,
  onEditorReady,
  onViewerReady,
  files,
  keyboard,
  onReady,
}: MockDesktopProps): React.ReactElement {
  const shell = React.useRef<DesktopShell>(null);
  const [session] = React.useState(
    () => new NotesSession(openNotes(notes ?? createMemoryStore(), firstNotes), createPageHost()),
  );
  const [editorSession] = React.useState(
    () => new EditorSession(createPageEditorHost(editorDisk), editor ?? createMemoryStore()),
  );
  const [weatherSession] = React.useState(() => openWeather(weather ?? createMemoryStore()));
  const [resolved] = React.useState(() => {
    let viewerRef: ViewerSession | null = null;
    const openViewer = (id: string, siblings?: readonly MediaEntry[]): void => {
      shell.current?.open('viewer');
      void viewerRef?.openById(id, siblings);
    };
    const baseMedia = files?.media ?? createMockMediaBridge(openViewer);
    const media = baseMedia.openInViewer ? baseMedia : { ...baseMedia, openInViewer: openViewer };
    const viewerSession = new ViewerSession(media);
    viewerRef = viewerSession;
    const programFiles: ProgramFiles = files
      ? { ...files, media }
      : {
          disk: createMockFiles({
            app: (appId) => shell.current?.open(appId),
            file: (id) => {
              const kind = mediaKindOf(id);
              if (kind === 'image' || kind === 'video' || kind === 'pdf') openViewer(id);
              else {
                shell.current?.open('editor');
                void editorSession.openPath(id);
              }
            },
          }),
          media,
        };
    return { viewerSession, programFiles };
  });
  const { viewerSession, programFiles } = resolved;
  const editorReadyRef = React.useRef(onEditorReady);
  const viewerReadyRef = React.useRef(onViewerReady);
  React.useEffect(() => {
    editorReadyRef.current?.(editorSession);
    viewerReadyRef.current?.(viewerSession);
  }, [editorSession, viewerSession]);
  const [system] = React.useState(() =>
    createMockSystem({
      content: createPrograms(
        session,
        pages,
        programFiles,
        editorSession,
        viewerSession,
        weatherSession,
      ),
      menus: (app) =>
        app === 'notes'
          ? notesMenus(session)
          : app === 'editor'
            ? editorMenus(editorSession)
            : app === 'viewer'
              ? viewerMenus(viewerSession)
              : undefined,
      startMs,
      ...(store ? { store } : {}),
    }),
  );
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
      ready.current?.(next, system);
    },
    [system],
  );
  return (
    <Box boxRef={root} style={{ layout: { position: 'absolute', inset: insets(0) } }}>
      <Desktop ports={system.ports} screens={screens} wishes={first} onShell={tell} />
    </Box>
  );
}
