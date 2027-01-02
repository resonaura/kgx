/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { AppHost } from '@kgx/app';
import { Themed, type SettingsPort } from '@kgx/desktop';
import { colorToken, insets, SolidMaterial, transparentColor } from '@kgx/ir';
import { useWindowSize, type KgxWindow, type OpenWindowOptions } from '@kgx/react';
import { KGX_CANVAS_HOST } from '@kgx/renderer-canvas/portable';
import { KGX_CONTENT_HOST, provideFileReading } from '@kgx/renderer-native';
import { mizu } from '@kgx/theme-mizu';
import {
  Box,
  KgxUiProvider,
  SystemDialogHostProvider,
  SystemMenuHostProvider,
} from '@kgx/ui';
import type { HapticPort } from '@kgx/haptics';
import type { SystemDialogHost, SystemMenuHost } from '@kgx/host';
import type { FsService, YuzuHost } from '@kgx/yuzu-host';
import type { ShellLink } from '@kgx/yuzu-host/node';
import type {
  ProgramWindows,
  RunningProgram,
  ShownWindow,
  SpaceControls,
  Space,
  SpaceRect,
  WindowWish,
} from '@kgx/yuzu-host/program';
import type { Bundle } from '@kgx/yuzu-registry/node';
import { provideCanvas } from './canvas.js';
import { createNativeWindowDialogHost, type NativeWindowDialogHost } from './dialogs.js';
import { createIpcSystemMenuHost, type IpcSystemMenuHost } from './context-menu.js';
import { loadProgram } from './load.js';
import { readFileHere } from './dropped.js';
import { settingsFrom } from './settings.js';

const CONTENT_HOST = { ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST };

export type HostWindow = Pick<KgxWindow, 'render' | 'focus' | 'close' | 'onClose'> &
  Partial<
    Pick<
      KgxWindow,
      | 'minimize'
      | 'zoom'
      | 'toggleFullscreen'
      | 'startMove'
      | 'dragFiles'
      | 'setBlurRegions'
      | 'resize'
    >
  > & {
    readonly renderer?: { readonly isWindowActive?: () => boolean };
  };

export interface RunOptions<Window extends HostWindow> {
  readonly bundle: Bundle;
  readonly files: readonly string[];
  /** Starts without a window, and waits until it is opened. */
  readonly waits?: boolean;
  /** There is no shell: the menus are those of the desktop around. */
  readonly alone?: boolean;
  readonly link: ShellLink;
  readonly fs: FsService;
  readonly openWindow: (options: OpenWindowOptions) => Window;
  /** The services that do not come from the shell: the clipboard, dialogs and the window itself. */
  readonly base: (window: Window) => AppHost;
  /** Optional trackpad haptic feedback controller shared by the app's windows. */
  readonly haptics?: HapticPort;
  /** The session of the person ends: the program closes its windows and saves. */
  readonly leave?: AbortSignal;
  readonly report: (message: string) => void;
}

function useWindowActive(readActive: (() => boolean) | undefined): boolean {
  const [active, setActive] = React.useState(() => {
    try {
      return readActive ? readActive() : true;
    } catch {
      return true;
    }
  });
  React.useEffect(() => {
    if (!readActive) return undefined;
    const check = (): void => {
      try {
        const next = readActive();
        setActive((prev) => (prev === next ? prev : next));
      } catch {
        // Window may already be closing; keep last state.
      }
    };
    const timer = setInterval(check, 250);
    return () => clearInterval(timer);
  }, [readActive]);
  return active;
}

/** The program in the colours that the person has chosen for the whole desktop. */
function Frame({
  render,
  settings,
  dialogs,
  menus,
  haptics,
  controls,
  readActive,
  backdrop,
  setContentProtected,
  resize,
  dragFiles,
  transparent = false,
}: {
  readonly render: WindowWish['render'];
  readonly settings: SettingsPort;
  readonly dialogs: SystemDialogHost;
  readonly menus: SystemMenuHost | null;
  readonly haptics?: HapticPort;
  readonly controls?: SpaceControls;
  readonly readActive?: () => boolean;
  readonly backdrop?: (parts: readonly SpaceRect[], look?: 'glass' | 'vibrancy') => void;
  readonly setContentProtected?: (protectedContent: boolean) => void;
  readonly resize?: (size: { readonly width: number; readonly height: number }) => void;
  readonly dragFiles?: Space['dragFiles'];
  readonly transparent?: boolean;
}) {
  const { wishes } = React.useSyncExternalStore(settings.subscribe, settings.state, settings.state);
  React.useEffect(() => {
    if (wishes.keyboard === 'command' || wishes.keyboard === 'control') {
      process.env.KGX_KEY_STYLE = wishes.keyboard;
    }
  }, [wishes.keyboard]);
  const { width, height } = useWindowSize({ intervalMs: 32 });
  const active = useWindowActive(readActive);
  const liveControls = React.useMemo(
    () => (controls ? { ...controls, active } : undefined),
    [controls, active],
  );
  const [hasBackdrop, setHasBackdrop] = React.useState(false);
  const handleBackdrop = React.useMemo(() => {
    if (!backdrop) return undefined;
    return (parts: readonly SpaceRect[], look?: 'glass' | 'vibrancy'): void => {
      setHasBackdrop(parts.length > 0);
      backdrop(parts, look);
    };
  }, [backdrop]);
  const space = React.useMemo(
    () => ({
      width,
      height,
      ...(liveControls ? { controls: liveControls } : {}),
      ...(handleBackdrop ? { backdrop: handleBackdrop } : {}),
      ...(setContentProtected ? { setContentProtected } : {}),
      ...(resize ? { resize } : {}),
      ...(dragFiles ? { dragFiles } : {}),
    }),
    [width, height, liveControls, handleBackdrop, setContentProtected, resize, dragFiles],
  );
  return (
    <KgxUiProvider
      contentHost={CONTENT_HOST}
      design={mizu}
      mode={wishes.dark ? 'dark' : 'light'}
      {...(haptics ? { haptics } : {})}
    >
      <Themed wishes={wishes}>
        <SystemDialogHostProvider host={dialogs}>
          <SystemMenuHostProvider host={menus}>
            <Box
              style={{
                layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
                material: new SolidMaterial(
                  transparent || hasBackdrop ? transparentColor : colorToken('surface'),
                ),
                typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
              }}
            >
              {render(space)}
            </Box>
          </SystemMenuHostProvider>
        </SystemDialogHostProvider>
      </Themed>
    </KgxUiProvider>
  );
}

type Shown = ShownWindow & { readonly render: (render: WindowWish['render']) => void };

/** The windows of one program. */
class Windows<Window extends HostWindow> implements ProgramWindows {
  private readonly shown: Shown[] = [];
  private readonly closed = new Set<() => void>();
  private readonly dialogs: NativeWindowDialogHost;
  private readonly menus: IpcSystemMenuHost | null;
  private readonly dialogMenus: IpcSystemMenuHost | null;

  constructor(
    private readonly options: RunOptions<Window>,
    private readonly settings: SettingsPort,
  ) {
    const appId = options.bundle.manifest.id;
    const ipc = options.alone === true ? null : options.link.services.ipc;
    this.menus = ipc ? createIpcSystemMenuHost(ipc, appId, 'main') : null;
    this.dialogMenus = ipc ? createIpcSystemMenuHost(ipc, appId, 'dialog') : null;
    this.dialogs = createNativeWindowDialogHost({
      appId,
      appName: options.bundle.manifest.name,
      settings,
      contentHost: CONTENT_HOST,
      openWindow: options.openWindow,
      menus: this.dialogMenus,
      ...(options.haptics ? { haptics: options.haptics } : {}),
      compositorBackdrop: options.alone !== true,
    });
  }

  readonly all = (): readonly Shown[] => [...this.shown];

  readonly open = ({ render, ...wish }: WindowWish): Shown => {
    const window = this.show(wish);
    window.render(render);
    return window;
  };

  /** With nothing in it yet. */
  show(wish: Omit<WindowWish, 'render'>): Shown {
    const { bundle, openWindow, base } = this.options;
    const { manifest } = bundle;
    const { title: ownTitle, maxWidth, maxHeight, ...size } = manifest.window;
    const { frame, transparent, ...windowWish } = wish;
    const clientFrame = frame === 'client' || (frame === undefined && ownTitle !== undefined);
    const resizable = maxWidth === undefined && maxHeight === undefined;
    const window = openWindow({
      title: manifest.name,
      appId: manifest.id,
      ...size,
      ...windowWish,
      resizable,
      ...(transparent ? { transparent: true } : {}),
      ...(clientFrame
        ? {
            decorations: 'client',
            titlebarTransparent: true,
          }
        : {}),
    });
    const controls: SpaceControls | undefined = clientFrame
      ? {
          active: true,
          onClose: () => window.close(),
          onMinimize: () => window.minimize?.(),
          ...(resizable ? { onZoom: () => window.zoom?.() } : {}),
        }
      : undefined;
    const backdrop =
      window.setBlurRegions !== undefined
        ? (parts: readonly SpaceRect[]) => window.setBlurRegions?.(parts)
        : undefined;
    const resize =
      window.resize !== undefined
        ? ({ width, height }: { readonly width: number; readonly height: number }) =>
            window.resize?.(width, height)
        : undefined;
    const dragFiles = window.dragFiles && ((paths: readonly string[]) => window.dragFiles?.(paths));
    const setContentProtected = (protectedContent: boolean): void => {
      void this.options.link.services.ipc
        .send('shell', 'drm:content-protected', {
          appId: manifest.id,
          protected: protectedContent,
        })
        .catch(() => undefined);
    };
    const readActive =
      typeof window.renderer?.isWindowActive === 'function'
        ? () => window.renderer!.isWindowActive!()
        : undefined;
    let host: AppHost | undefined;
    const shown: Shown = {
      get host() {
        host ??= base(window);
        return host;
      },
      focus: () => window.focus(),
      close: () => {
        setContentProtected(false);
        window.close();
      },
      onClose: (listener) => window.onClose(listener),
      render: (render) =>
        window.render(
          <Frame
            render={render}
            settings={this.settings}
            dialogs={this.dialogs}
            menus={this.menus}
            {...(this.options.haptics ? { haptics: this.options.haptics } : {})}
            setContentProtected={setContentProtected}
            {...(controls ? { controls } : {})}
            {...(readActive ? { readActive } : {})}
            {...(backdrop ? { backdrop } : {})}
            {...(resize ? { resize } : {})}
            {...(dragFiles ? { dragFiles } : {})}
            {...(transparent ? { transparent: true } : {})}
          />,
        ),
    };
    this.shown.push(shown);
    window.onClose(() => {
      setContentProtected(false);
      const idx = this.shown.indexOf(shown);
      if (idx >= 0) this.shown.splice(idx, 1);
      if (this.shown.length === 0) this.dialogs.closeAll();
      for (const listener of this.closed) listener();
    });
    return shown;
  }

  readonly onClosed = (listener: () => void): void => void this.closed.add(listener);

  readonly close = (): void => {
    this.menus?.dispose();
    this.dialogMenus?.dispose();
    this.dialogs.closeAll();
    for (const window of this.all()) window.close();
  };

  get newest(): AppHost {
    const window = this.shown.at(-1);
    if (!window) throw new Error('This program has no window now.');
    return window.host;
  }
}

/** What belongs to a window comes from the one that is open now, and not from a closed one. */
const hostOf = <Window extends HostWindow>(
  windows: Windows<Window>,
  { bundle, fs, link, alone }: RunOptions<Window>,
): YuzuHost => ({
  get platform() {
    return windows.newest.platform;
  },
  get window() {
    return windows.newest.window;
  },
  get clipboard() {
    return windows.newest.clipboard;
  },
  get notifications() {
    return windows.newest.notifications;
  },
  get dialogs() {
    return windows.newest.dialogs;
  },
  get secureStorage() {
    return windows.newest.secureStorage;
  },
  get appearance() {
    return windows.newest.appearance;
  },
  get lifecycle() {
    return windows.newest.lifecycle;
  },
  get instance() {
    return windows.newest.instance;
  },
  get launch() {
    return windows.newest.launch;
  },
  get tray() {
    return windows.newest.tray;
  },
  get power() {
    return windows.newest.power;
  },
  ...link.services,
  get applicationMenu() {
    return alone ? windows.newest.applicationMenu : link.services.applicationMenu;
  },
  appId: bundle.manifest.id,
  fs,
});

/**
 * Runs the program of a bundle. Settles when its last window is closed and all is saved; one that
 * stays runs until the session ends.
 */
export async function runBundle<Window extends HostWindow>(
  options: RunOptions<Window>,
): Promise<void> {
  const { bundle, files, link, leave, report } = options;
  const { manifest } = bundle;
  if (link.app !== manifest.id)
    throw new Error(`The shell started this process for ${link.app}, not for ${manifest.id}.`);
  provideCanvas();
  provideFileReading(readFileHere);
  // The program is read before there is a window, so one that is broken shows no empty one.
  const program = await loadProgram(bundle.main);
  const { desktop } = link;
  const windows = new Windows(options, settingsFrom(desktop, report));
  const ended = Promise.withResolvers<void>();
  let busy: RunningProgram['busy'];
  const rest = (): void => {
    if (!manifest.stays && windows.all().length === 0 && busy?.state() !== true) ended.resolve();
  };
  windows.onClosed(rest);
  const end = (): void => {
    windows.close();
    ended.resolve();
  };
  leave?.addEventListener('abort', end);
  // A shell that asks while the program still starts is answered once it has.
  const asked: (readonly string[])[] = [];
  let open = (more: readonly string[]): void => void asked.push(more);
  const stops = [link.onOpen((more) => open(more)), link.onQuit(end)];
  try {
    let main = manifest.many ? undefined : windows.show({});
    const running: RunningProgram = await program.start({
      host: hostOf(windows, options),
      desktop,
      windows,
      files: manifest.many ? [] : files,
      resources: bundle.resources,
    });
    const { render, search } = running;
    busy = running.busy;
    if (busy) stops.push(busy.subscribe(rest));
    if (search)
      stops.push(link.onSearch(async (query) => JSON.parse(JSON.stringify(await search(query)))));
    if (main) {
      if (!render) throw new Error('This program shows nothing.');
      if (windows.all().length > 0) main.render(render);
      open = (more) => {
        if (windows.all().length === 0) {
          main = windows.show({});
          main.render(render);
        } else {
          main?.focus();
        }
        running.open?.(more);
      };
    } else {
      open = (more) => running.open?.(more);
      if (options.waits !== true && leave?.aborted !== true) open(files);
      rest();
    }
    for (const more of asked.splice(0)) open(more);
    await ended.promise;
    windows.close();
    if (running.end) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        Promise.resolve(running.end()).catch((error: unknown) => report(`end: ${String(error)}`)),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 2500);
        }),
      ]);
      if (timer !== undefined) clearTimeout(timer);
    }
  } catch (error) {
    windows.close();
    throw error;
  } finally {
    leave?.removeEventListener('abort', end);
    for (const stop of stops) stop();
  }
}
