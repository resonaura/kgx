/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import './metered.js';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import {
  createMockFiles,
  createPageHost,
  createPageDisplays,
  createPageStore,
  createPageTerminal,
  installBrowserCapture,
  MockDesktop,
  WebPlatformLockAdapter,
  UserAvatarSettings,
  BiometricsSettings,
  type MockParts,
  type ProgramFiles,
  type SettingsPage,
} from '@kgx/desktop/mocks';
import {
  LockScreenController,
  splitWishesConfig,
  type DesktopShell,
  type ScreenLayout,
} from '@kgx/desktop';
import type { UiContentHost } from '@kgx/host';
import { mizu } from '@kgx/theme-mizu';
import { Button, KgxUiProvider, Picker, Section } from '@kgx/ui';
import {
  APPLICATIONS,
  createFakeRecents,
  createPageDisks,
  editorDiskOf,
  mediaBridgeOf,
  openFiles,
  placesOf,
  remembered,
} from '@kgx/yuzu-files';
import {
  FilesSession,
  PROGRAMS,
  setDefaultSyncProxy,
  SYNC_PROXY_PATH,
  TerminalSession,
  textData,
} from '@kgx/desktop/programs';
import { openRates } from '@kgx/yuzu-search';
import { parseRendererMode, STUDIO_RENDERER_PARAM, type Renderer } from './routes.js';
import { pageSearch } from './search.js';
import { DISKS, openSystem, SERVERS } from './system.js';
import { startWasm } from './wasm.js';

/** `?screens=2` puts two screens side by side, `?dark` begins in the dark where no settings are saved. */
const wanted = new URLSearchParams(location.search);
const RENDERER_KEY = 'kgx.desktop.renderer.v1';

// Route browser sync requests (iCloud SRP/CloudKit, Immich, ResoMD) through Studio's Vite dev proxy.
setDefaultSyncProxy(SYNC_PROXY_PATH);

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

const platform = new WebPlatformLockAdapter(
  undefined,
  (action) => {
    if (action === 'restart') location.reload();
    else lock.idle(false, true, true);
  },
  console.warn,
  import.meta.env.DEV && wanted.has('demo-touch'),
  () => new Worker(new URL('./face/inference.ts', import.meta.url), { type: 'module' }),
);
const lock = new LockScreenController(platform);
const capture = installBrowserCapture({
  enabled: () => lock.state().phase === 'UNLOCKED',
  guardUnloadInFullscreen: true,
});

function CaptureSetting(): React.ReactElement {
  const [full, setFull] = React.useState(() => capture.isFullscreen());
  React.useEffect(() => {
    const sync = (): void => setFull(capture.isFullscreen());
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const lockNote = capture.supportsKeyboardLock()
    ? 'In fullscreen, Chromium Keyboard Lock also captures OS/browser chords like Command/Alt+Tab, Cmd+W, and Escape.'
    : 'Browser shortcuts and trackpad swipes are intercepted; use fullscreen for maximum capture.';
  return (
    <Section header="Input Capture" footer={lockNote}>
      <Button
        onPress={() => {
          void (full ? capture.exitFullscreen() : capture.requestFullscreen());
        }}
      >
        {full ? 'Exit Fullscreen Capture' : 'Enter Fullscreen Capture'}
      </Button>
    </Section>
  );
}

const PAGES: readonly SettingsPage[] = [
  {
    id: 'Users & Groups',
    label: 'Users & Groups',
    icon: 'user',
    profile: platform.profile,
    content: <UserAvatarSettings platform={platform} />,
  },
  {
    id: 'Biometrics',
    label: 'Touch ID & Face Unlock',
    icon: 'shield-check',
    content: <BiometricsSettings platform={platform} />,
  },

  {
    id: 'Renderer',
    label: 'Renderer',
    icon: 'monitor',
    content: (
      <>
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
        <CaptureSetting />
      </>
    ),
  },
];

/** With `?screens=2` the page is two displays, which stand as the settings arrange them. */
const DISPLAYS =
  wanted.get('screens') === '2'
    ? createPageDisplays(
        [
          {
            id: 'main',
            frame: { x: 0, y: 0, width: Math.round(innerWidth * 0.58), height: innerHeight },
            scale: devicePixelRatio,
          },
          {
            id: 'side',
            frame: {
              x: Math.round(innerWidth * 0.58),
              y: 0,
              width: innerWidth - Math.round(innerWidth * 0.58),
              height: Math.round(innerHeight * 0.86),
            },
            scale: devicePixelRatio,
          },
        ],
        createPageStore('kgx.desktop.displays.v1'),
      )
    : undefined;

function layout(): readonly ScreenLayout[] {
  const { innerWidth: width, innerHeight: height } = globalThis;
  return (
    DISPLAYS?.layout(width, height) ?? [
      { id: 'main', frame: { x: 0, y: 0, width, height }, scale: devicePixelRatio },
    ]
  );
}

/** Whether the browser says that this computer is on a cable. Most of them do not say. */
function onCable(): boolean {
  if (wanted.has('cable')) return wanted.get('cable') !== '0';
  const { connection } = navigator as Navigator & {
    readonly connection?: { readonly type?: string };
  };
  return connection?.type === 'ethernet';
}

/** Settings, open windows and notes stay in this browser from one visit to the next. */
const STORE = createPageStore('kgx.desktop.shell.v1');
const NOTES = createPageStore('kgx.desktop.notes.v1');
const CALENDAR = createPageStore('kgx.desktop.calendar.v1');
const CLOCK = createPageStore('kgx.desktop.clock.v1');
const keep = (name: string) => createPageStore(`kgx.desktop.${name}.v1`);

let shell: DesktopShell | undefined;
let parts: MockParts | undefined;

/** Starts a program, and gives it the files that it knows what to do with. */
async function launch(app: string, files: readonly string[]): Promise<void> {
  shell?.open(app);
  if (app === 'editor') for (const path of files) await parts?.editor.openPath(path);
  if (app === 'viewer' && files[0] !== undefined) await parts?.viewer.openById(files[0]);
  if (app !== 'notes' || files.length === 0) return;
  const texts = await Promise.all(
    files.map(async (path) => ({
      name: path.slice(path.lastIndexOf('/') + 1),
      data: textData('text/plain', await fs.readText(path)),
    })),
  );
  parts?.notes.takeTexts(texts);
}

const { fs, associations, registry } = openSystem(
  PROGRAMS.map(({ id, name, opens = [] }) => ({ id, name, opens, categories: [], system: true })),
  (app, files) => {
    launch(app, files).catch((error: unknown) => console.error(`${app}: ${String(error)}`));
  },
).host('files');
const session = new FilesSession(createPageStore('kgx.desktop.files.v1'));
const { volumes, storage } = await createPageDisks(fs, {
  name: 'YuzuOS',
  disks: DISKS,
  servers: SERVERS,
  store: createPageStore('kgx.desktop.disks.v1'),
  estimate: () => navigator.storage.estimate(),
});
const recents = createFakeRecents();
const opening = remembered(
  {
    ...associations,
    list: () => registry.list(),
    open: (id, files) => registry.open(id, files),
  },
  recents,
  (message) => console.error(message),
);
const FILES: ProgramFiles = {
  disk: openFiles({
    fs,
    programs: createMockFiles(),
    opening,
    recents,
    volumes,
    wishes: session.wishes,
    launch: (app) => shell?.open(app),
  }),
  places: placesOf(fs.places),
  media: mediaBridgeOf(fs),
  first: APPLICATIONS,
  volumes,
  storage,
  session,
  onCopy: (text) => page.copy(text),
  takers: async (paths) => {
    const each = await Promise.all(
      paths.map(async (path) => {
        // A folder opens in Files already; the terminal begins in it.
        if ((await fs.stat(path))?.kind === 'folder') return ['terminal'];
        const able = await associations.appsFor(await associations.typeOf(path));
        return able.map(({ id }) => id);
      }),
    );
    return (each[0] ?? []).filter((id) => each.every((some) => some.includes(id)));
  },
  openWith: (app, paths) => {
    if (app === 'terminal') {
      terminal.folder = paths[0];
      shell?.launch(app);
    } else void opening.open(app, paths);
  },
};

const EDITOR = createPageStore('kgx.desktop.editor.v1');
const EDITOR_DISK = editorDiskOf(fs);
const WEATHER = createPageStore('kgx.desktop.weather.v1');
const CALCULATOR = createPageStore('kgx.desktop.calculator.v1');
const MONITOR = createPageStore('kgx.desktop.monitor.v1');
const FONTS = createPageStore('kgx.desktop.fonts.v1');
const WIDGETS = createPageStore('kgx.desktop.widgets.v1');
const SHORTCUTS = createPageStore('kgx.desktop.shortcuts.v1');
const CAPTURE = createPageStore('kgx.desktop.capture.v1');
const CONTROLS = createPageStore('kgx.desktop.controls.v1');
const RATES = createPageStore('kgx.desktop.rates.v1');
const ratesOf = openRates({ store: RATES });

/** The shell of the page works on the same disk as Files. */
const page = createPageHost();
const terminal = new TerminalSession(
  createPageTerminal(
    {
      home: fs.places.home,
      list: (path) => fs.list(path),
      stat: (path) => fs.stat(path),
      read: (path) => fs.readText(path),
      write: (path, text) => fs.write(path, text),
      makeFolder: (path) => fs.makeFolder(path),
      move: (from, to) => fs.move(from, to),
      copy: (from, to) => fs.copy(from, to),
      trash: (path) => fs.trash(path),
    },
    { copy: page.copy, link: page.openLink },
  ),
  createPageStore('kgx.desktop.terminal.v1'),
);

/** A page has no safe place for a key, so it is gone with the page. */
let key: string | null = null;
const secret = {
  get: () => Promise.resolve(key),
  set: (text: string | null) => {
    key = text;
    return Promise.resolve();
  },
};

/** What the engine draws is one canvas, so a picture of it is a picture of the screen. */
async function screenshot(): Promise<void> {
  const canvas = document.querySelector('canvas');
  if (!canvas) throw new Error('There is nothing to take a picture of.');
  // The search has to be gone from the screen, and the picture is only there within a frame.
  await new Promise((done) => setTimeout(done, 400));
  const blob = await new Promise<Blob | null>((done) =>
    requestAnimationFrame(() => canvas.toBlob(done)),
  );
  if (!blob) throw new Error('The browser gives no picture of the screen.');
  const name = `Screenshot ${new Date().toISOString().slice(0, 19).replaceAll(':', '.')}.png`;
  await fs.write(`${fs.places.pictures}/${name}`, new Uint8Array(await blob.arrayBuffer()));
}

const search = pageSearch({
  ...(renderer === 'wasm' ? { screenshot } : {}),
  fs,
  files: session,
  copy: page.copy,
  openLink: page.openLink,
  openFile: async (path) => {
    const [app] = await associations.appsFor(await associations.typeOf(path));
    if (!app) throw new Error('No program opens this file.');
    await opening.open(app.id, [path]);
  },
  habits: createPageStore('kgx.desktop.habits.v1'),
  timers: createPageStore('kgx.desktop.timers.v1'),
  rates: RATES,
  secret,
});

const WALLPAPER_SEARCH_PATHS: readonly string[] = [
  `${fs.places.home}/.local/share/yuzuos/wallpapers`,
  `${fs.places.pictures}/Wallpapers`,
  '/usr/share/yuzuos/wallpapers',
];

const mirrorConfigToVfs = (made: DesktopShell): void => {
  let last = made.calm().wishes;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const writeSplit = (): void => {
    const split = splitWishesConfig(made.calm().wishes);
    const dir = `${fs.places.home}/.config/yuzuos`;
    void fs.write(`${dir}/appearance.json`, `${JSON.stringify(split.appearance, null, 2)}\n`);
    void fs.write(`${dir}/wallpaper.json`, `${JSON.stringify(split.wallpaper, null, 2)}\n`);
    void fs.write(`${dir}/desktop.json`, `${JSON.stringify(split.desktop, null, 2)}\n`);
  };
  writeSplit();
  made.subscribeCalm(() => {
    const current = made.calm().wishes;
    if (current === last) return;
    last = current;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      writeSplit();
    }, 300);
  });
};

/** The shell on a whole page, as on a computer of its own. */
function Page({
  host,
  onRegisterFontBytes,
}: {
  readonly host?: UiContentHost;
  readonly onRegisterFontBytes?: (bytes: Uint8Array) => void;
}) {
  const [screens, setScreens] = React.useState(layout);
  React.useEffect(() => {
    const resize = (): void => setScreens(layout());
    window.addEventListener('resize', resize);
    const leave = DISPLAYS?.port.subscribe(resize);
    return () => {
      window.removeEventListener('resize', resize);
      leave?.();
    };
  }, []);
  return (
    <KgxUiProvider design={mizu} mode="dark" {...(host ? { contentHost: host } : {})}>
      <MockDesktop
        cable={onCable()}
        displays={DISPLAYS?.port}
        screens={screens}
        wishes={{
          dark: wanted.has('dark'),
          wallpaper: 'glide-ocean',
          wallpaperBehavior: 'automatic',
        }}
        webLock={lock}
        pages={PAGES}
        store={STORE}
        notes={NOTES}
        calendar={CALENDAR}
        editor={EDITOR}
        editorDisk={EDITOR_DISK}
        weather={WEATHER}
        calculator={CALCULATOR}
        monitor={MONITOR}
        clock={CLOCK}
        fonts={FONTS}
        widgetsStore={WIDGETS}
        shortcutsStore={SHORTCUTS}
        captureStore={CAPTURE}
        controlsStore={CONTROLS}
        keep={keep}
        onRegisterFontBytes={onRegisterFontBytes}
        rates={ratesOf}
        files={FILES}
        terminal={terminal}
        search={search}
        secret={secret}
        wallpapers={{ searchPaths: WALLPAPER_SEARCH_PATHS }}
        onEnd={(how) => {
          if (how === 'lock') lock.lock();
          if (how === 'restart' || how === 'restart-shell') location.reload();
        }}
        onReady={(made, _system, all) => {
          shell = made;
          parts = all;
          mirrorConfigToVfs(made);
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
    ({ host, render, registerFont }) => {
      render(<Page host={host} onRegisterFontBytes={registerFont} />);
      // The engine hears keys through a field of its own, which else waits for the first press.
      document.querySelector('textarea')?.focus();
    },
    (error: unknown) => failed(root, error),
  );
}
