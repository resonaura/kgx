/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { LockScreenController, type DesktopShell, type ScreenLayout } from '@kgx/desktop';
import {
  BiometricsSettings,
  createMockFiles,
  createPageDisplays,
  createPageHost,
  createPageStore,
  createPageTerminal,
  installBrowserCapture,
  MockDesktop,
  WebPlatformLockAdapter,
  webPeople,
  type MockParts,
  type ProgramFiles,
  type SettingsPage,
} from '@kgx/desktop/mocks';
import {
  FilesSession,
  PROGRAMS,
  setDefaultSyncProxy,
  TerminalSession,
  textData,
} from '@kgx/desktop/programs';
import type { UiContentHost } from '@kgx/host';
import { mizu } from '@kgx/theme-mizu';
import { Button, KgxUiProvider, Section } from '@kgx/ui';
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
import { createPageSystem, type DiskImage } from '@kgx/yuzu-host/web';
import { openRates } from '@kgx/yuzu-search';
import { createWebAppHost } from '@kgx/app/web';
import { YUZU_PROXY_PATH } from '../server/proxy-auth.js';
import { startStandWasm } from './wasm-singleton.js';
import { installHardenedWasmProxy } from './web-proxy.js';

const DEMO_HOME = '/home/yuzu';
const DEMO_FOLDERS = ['Desktop', 'Documents', 'Notes', 'Downloads', 'Music', 'Pictures', 'Videos'];

const DEMO_IMAGE: DiskImage = {
  time: Date.UTC(2027, 0, 1, 12, 0),
  entries: [
    { path: '/home', protected: true },
    { path: DEMO_HOME, protected: true },
    ...DEMO_FOLDERS.map((f) => ({ path: `${DEMO_HOME}/${f}`, protected: true })),
    {
      path: `${DEMO_HOME}/Documents/Welcome.txt`,
      data: 'YuzuOS WASM Demo Stand\n\nRunning in browser sandbox mode with hardened proxy and atomic HMR.\n',
    },
    {
      path: `${DEMO_HOME}/Desktop/Quick Notes.md`,
      data: '# YuzuOS Demo Stand\n\n- Standalone from KGX Studio\n- Hardened allowlisted proxy\n- Atomic HMR without WASM restart\n',
    },
  ],
};

setDefaultSyncProxy(YUZU_PROXY_PATH);

function DemoDesktopPage({
  host,
  onRegisterFontBytes,
  files,
  editorDisk,
  terminal,
  lock,
  pages,
  displays,
  rates,
  onReady,
}: {
  readonly host: UiContentHost;
  readonly onRegisterFontBytes: (bytes: Uint8Array) => void;
  readonly files: ProgramFiles;
  readonly editorDisk: ReturnType<typeof editorDiskOf>;
  readonly terminal: TerminalSession;
  readonly lock: LockScreenController;
  readonly pages: readonly SettingsPage[];
  readonly displays: ReturnType<typeof createPageDisplays>;
  readonly rates: ReturnType<typeof openRates>;
  readonly onReady: (shell: DesktopShell, parts: MockParts) => void;
}): React.ReactElement {
  const layout = React.useCallback(
    (): readonly ScreenLayout[] => [
      {
        id: 'main',
        frame: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight },
        scale: window.devicePixelRatio,
      },
    ],
    [],
  );

  const [screens, setScreens] = React.useState(layout);
  React.useEffect(() => {
    const sync = (): void => setScreens(layout());
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [layout]);

  const keep = React.useCallback((name: string) => createPageStore(`yuzu.stand.${name}.v1`), []);

  return (
    <KgxUiProvider design={mizu} mode="dark" contentHost={host}>
      <MockDesktop
        displays={displays.port}
        screens={screens}
        wishes={{
          dark: true,
          wallpaper: 'glide-ocean',
          wallpaperBehavior: 'automatic',
        }}
        webLock={lock}
        pages={pages}
        store={keep('shell')}
        notes={keep('notes')}
        calendar={keep('calendar')}
        editor={keep('editor')}
        editorDisk={editorDisk}
        weather={keep('weather')}
        calculator={keep('calculator')}
        monitor={keep('monitor')}
        clock={keep('clock')}
        fonts={keep('fonts')}
        widgetsStore={keep('widgets')}
        shortcutsStore={keep('shortcuts')}
        captureStore={keep('capture')}
        controlsStore={keep('controls')}
        keep={keep}
        onRegisterFontBytes={onRegisterFontBytes}
        rates={rates}
        files={files}
        terminal={terminal}
        keyboard={document.body}
        onEnd={(how) => {
          if (how === 'lock') lock.lock();
          if (how === 'restart' || how === 'restart-shell') location.reload();
        }}
        onReady={(made, _sys, all) => onReady(made, all)}
      />
    </KgxUiProvider>
  );
}

async function bootWebDemo(): Promise<void> {
  await installHardenedWasmProxy(YUZU_PROXY_PATH);
  const root = document.getElementById('root');
  if (!root) throw new Error('Missing #root element');

  const platform = new WebPlatformLockAdapter(
    undefined,
    (action) => {
      if (action === 'restart') location.reload();
      else lock.idle(false, true, true);
    },
    console.warn,
  );
  const lock = new LockScreenController(platform);
  const capture = installBrowserCapture({
    enabled: () => lock.state().phase === 'UNLOCKED',
    guardUnloadInFullscreen: true,
  });

  function BrowserCapturePage(): React.ReactElement {
    const [full, setFull] = React.useState(() => capture.isFullscreen());
    React.useEffect(() => {
      const sync = (): void => setFull(capture.isFullscreen());
      document.addEventListener('fullscreenchange', sync);
      return () => document.removeEventListener('fullscreenchange', sync);
    }, []);
    return (
      <Section footer="Browser WASM demo mode uses Keyboard Lock in fullscreen and the hardened YuzuOS proxy.">
        <Button
          onPress={() => void (full ? capture.exitFullscreen() : capture.requestFullscreen())}
        >
          {full ? 'Exit Fullscreen Capture' : 'Enter Fullscreen Capture'}
        </Button>
      </Section>
    );
  }

  const pages: readonly SettingsPage[] = [
    { id: 'Users & Groups', label: 'Users & Groups', icon: 'user', people: webPeople(platform) },
    {
      id: 'Biometrics',
      label: 'Touch ID & Face Unlock',
      icon: 'shield-check',
      content: <BiometricsSettings platform={platform} />,
    },
    {
      id: 'Input Capture',
      label: 'Input Capture',
      icon: 'keyboard',
      content: <BrowserCapturePage />,
    },
  ];

  let shell: DesktopShell | undefined;
  let parts: MockParts | undefined;
  const page = createPageHost();
  const { fs, associations, registry } = createPageSystem({
    name: 'yuzu.stand.system.v1',
    image: DEMO_IMAGE,
    home: DEMO_HOME,
    base: (app) => createWebAppHost({ appId: app }),
    apps: PROGRAMS.map(({ id, name, opens = [] }) => ({
      id,
      name,
      opens,
      categories: [],
      system: true,
    })),
    launch: (app, openedFiles) => {
      shell?.open(app);
      if (!parts) return;
      if (app === 'editor') for (const p of openedFiles) void parts.editor.openPath(p);
      if (app === 'viewer' && openedFiles[0]) void parts.viewer.openById(openedFiles[0]);
      if (app === 'notes' && openedFiles.length > 0) {
        void Promise.all(
          openedFiles.map(async (p) => ({
            name: p.slice(p.lastIndexOf('/') + 1),
            data: textData('text/plain', await fs.readText(p)),
          })),
        ).then((texts) => parts?.notes.takeTexts(texts));
      }
    },
  }).host('files');

  const session = new FilesSession(createPageStore('yuzu.stand.files.v1'));
  const { volumes, storage } = await createPageDisks(fs, {
    name: 'YuzuOS Demo',
    disks: [],
    servers: [],
    store: createPageStore('yuzu.stand.disks.v1'),
    estimate: () => navigator.storage.estimate(),
  });
  const recents = createFakeRecents();
  const opening = remembered(
    {
      ...associations,
      list: () => registry.list(),
      open: (id, list) => registry.open(id, list),
    },
    recents,
    console.error,
  );
  const terminal = new TerminalSession(
    createPageTerminal(
      {
        home: fs.places.home,
        list: (p) => fs.list(p),
        stat: (p) => fs.stat(p),
        read: (p) => fs.readText(p),
        write: (p, t) => fs.write(p, t),
        makeFolder: (p) => fs.makeFolder(p),
        move: (a, b) => fs.move(a, b),
        copy: (a, b) => fs.copy(a, b),
        trash: (p) => fs.trash(p),
      },
      { copy: page.copy, link: page.openLink },
    ),
    createPageStore('yuzu.stand.terminal.v1'),
  );
  const files: ProgramFiles = {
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
    onCopy: page.copy,
  };
  const editorDisk = editorDiskOf(fs);
  const displays = createPageDisplays([
    {
      id: 'main',
      frame: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight },
      scale: window.devicePixelRatio,
    },
  ]);
  const rates = openRates({ store: createPageStore('yuzu.stand.rates.v1') });

  const wasm = await startStandWasm(root, YUZU_PROXY_PATH);
  const mount = (Component: typeof DemoDesktopPage): void => {
    wasm.render(
      <Component
        host={wasm.host}
        onRegisterFontBytes={wasm.registerFont}
        files={files}
        editorDisk={editorDisk}
        terminal={terminal}
        lock={lock}
        pages={pages}
        displays={displays}
        rates={rates}
        onReady={(made, all) => {
          shell = made;
          parts = all;
        }}
      />,
    );
    document.querySelector('textarea')?.focus();
  };
  mount(DemoDesktopPage);

  // Atomic HMR: re-render React tree inside the surviving WASM engine without restarting it.
  if (import.meta.hot) {
    import.meta.hot.accept((nextMod: unknown) => {
      if (nextMod) mount(DemoDesktopPage);
    });
  }
}

bootWebDemo().catch((error: unknown) => {
  const root = document.getElementById('root');
  if (!root) return;
  root.dataset.failed = '';
  root.textContent = `YuzuOS WASM Demo Stand failed to start: ${error instanceof Error ? error.message : String(error)}`;
});
