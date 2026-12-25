/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { createRoot } from 'react-dom/client';
import {
  chooseMediaFiles,
  createMockFiles,
  createPageStore,
  MockDesktop,
  saveMediaBytes,
  type ProgramFiles,
  type SettingsPage,
} from '@kgx/desktop/mocks';
import type { DesktopShell, ScreenLayout } from '@kgx/desktop';
import { mediaKindOf, type EditorSession, type ViewerSession } from '@kgx/desktop/programs';
import type { UiContentHost } from '@kgx/host';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider, Picker, Section } from '@kgx/ui';
import { APPLICATIONS, editorDiskOf, mediaBridgeOf, openFiles, placesOf } from './files.js';
import { parseRendererMode, STUDIO_RENDERER_PARAM, type Renderer } from './routes.js';
import { openSystem } from './system.js';
import { startWasm } from './wasm.js';

/** `?screens=2` puts two screens side by side, `?dark` begins in the dark where no settings are saved. */
const wanted = new URLSearchParams(location.search);
const RENDERER_KEY = 'kgx.desktop.renderer.v1';

function saved(): string | null {
  try {
    return localStorage.getItem(RENDERER_KEY);
  } catch {
    // A page without storage has only its address to go by.
    return null;
  }
}

/** The address decides, then what the person chose, and the engine otherwise. */
const renderer: Renderer =
  parseRendererMode(wanted.get(STUDIO_RENDERER_PARAM)) ?? parseRendererMode(saved()) ?? 'wasm';

/** One engine owns the page while it is open, so another renderer needs the page anew. */
function choose(next: Renderer): void {
  if (next === renderer) return;
  const url = new URL(location.href);
  url.searchParams.delete(STUDIO_RENDERER_PARAM);
  try {
    localStorage.setItem(RENDERER_KEY, next);
  } catch {
    url.searchParams.set(STUDIO_RENDERER_PARAM, next);
  }
  location.replace(url);
}

const PAGES: readonly SettingsPage[] = [
  {
    id: 'Renderer',
    label: 'Renderer',
    icon: 'monitor',
    content: (
      <Section footer="The desktop starts anew with the other renderer.">
        <Picker<Renderer>
          label="Drawn by"
          selection={renderer}
          options={[
            { value: 'wasm', label: 'KazumiGX · WASM' },
            { value: 'dom', label: 'Browser · DOM' },
          ]}
          onSelectionChange={choose}
        />
      </Section>
    ),
  },
];

function layout(): readonly ScreenLayout[] {
  const { innerWidth: width, innerHeight: height } = globalThis;
  if (wanted.get('screens') !== '2') {
    return [{ id: 'main', frame: { x: 0, y: 0, width, height }, scale: devicePixelRatio }];
  }
  const first = Math.round(width * 0.58);
  return [
    { id: 'main', frame: { x: 0, y: 0, width: first, height }, scale: devicePixelRatio },
    {
      id: 'side',
      frame: { x: first + 8, y: 0, width: width - first - 8, height: Math.round(height * 0.86) },
      scale: devicePixelRatio,
    },
  ];
}

/** Settings, open windows, notes and editor preferences stay in this browser between visits. */
const STORE = createPageStore('kgx.desktop.shell.v1');
const NOTES = createPageStore('kgx.desktop.notes.v1');
const EDITOR = createPageStore('kgx.desktop.editor.v1');
const WEATHER = createPageStore('kgx.desktop.weather.v1');

let shell: DesktopShell | undefined;
let editorSession: EditorSession | undefined;
let viewerSession: ViewerSession | undefined;
const { fs } = openSystem([], (app) => shell?.open(app)).host('files');
const EDITOR_DISK = editorDiskOf(fs);
const MEDIA = mediaBridgeOf(fs, {
  openInViewer: (id, siblings) => {
    shell?.open('viewer');
    void viewerSession?.openById(id, siblings);
  },
  importLocal: chooseMediaFiles,
  exportLocal: saveMediaBytes,
});
const FILES: ProgramFiles = {
  disk: openFiles(fs, createMockFiles(), {
    app: (appId) => shell?.open(appId),
    file: (path) => {
      const kind = mediaKindOf(path);
      if (kind === 'image' || kind === 'video' || kind === 'pdf') {
        shell?.open('viewer');
        void viewerSession?.openById(path);
      } else {
        shell?.open('editor');
        void editorSession?.openPath(path);
      }
    },
  }),
  media: MEDIA,
  places: placesOf(fs),
  first: APPLICATIONS,
};

/** The shell on a whole page, as on a computer of its own. */
function Page({ host }: { readonly host?: UiContentHost }) {
  const [screens, setScreens] = React.useState(layout);
  React.useEffect(() => {
    const resize = (): void => setScreens(layout());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  return (
    <KgxUiProvider design={mizu} mode="dark" {...(host ? { contentHost: host } : {})}>
      <MockDesktop
        screens={screens}
        wishes={{ dark: wanted.has('dark') }}
        pages={PAGES}
        store={STORE}
        notes={NOTES}
        editor={EDITOR}
        weather={WEATHER}
        editorDisk={EDITOR_DISK}
        onEditorReady={(made) => {
          editorSession = made;
        }}
        onViewerReady={(made) => {
          viewerSession = made;
        }}
        files={FILES}
        onReady={(made) => {
          shell = made;
        }}
        {...(host ? { keyboard: document.body } : {})}
      />
    </KgxUiProvider>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('The root of the page is missing.');

/** Says why there is no desktop and offers the renderer that every browser has. */
function failed(place: HTMLElement, error: unknown): void {
  const text = document.createElement('p');
  text.textContent = `The KazumiGX engine did not start: ${error instanceof Error ? error.message : String(error)}`;
  const button = document.createElement('button');
  button.textContent = 'Use the browser instead';
  button.addEventListener('click', () => choose('dom'));
  place.replaceChildren(text, button);
  place.dataset.failed = '';
}

if (renderer === 'dom') {
  createRoot(root).render(
    <React.StrictMode>
      <Page />
    </React.StrictMode>,
  );
} else {
  startWasm(root).then(
    ({ host, render }) => render(<Page host={host} />),
    (error: unknown) => failed(root, error),
  );
}
