/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import type { DesktopShell } from '@kgx/desktop';
import { createHotProgramRegistry, type MockParts } from '@kgx/desktop/mocks';
import { TerminalSession } from '@kgx/desktop/programs';
import {
  applyNativeAppIcon,
  installQuitHook,
  setMacWindowFloating,
  setMacWindowVisible,
  setNativeProcessName,
} from '@kgx/platform-desktop';
import { openWindow, type KgxWindow } from '@kgx/react';
import { KGX_CANVAS_HOST } from '@kgx/renderer-canvas/portable';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import type { DesktopGesture } from '@kgx/spaces';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { createSystemMonitor } from '@kgx/yuzu-monitor/client';
import { createNativeFilesStack } from './host/files.js';
import { createDevHotClient } from './host/hot-client.js';
import { loadStandConfig, resolveStandPaths, saveStandConfig } from './host/paths.js';
import { createDiskStore } from './host/store.js';
import {
  captureNativeScreenshot,
  createHostBatteryValue,
  decodePngIconRgba,
  installSkiaCanvas,
  loadBundledNativeFonts,
  openExternalUrl,
  registerBundledNativeWallpapers,
  resolveDesktopIconPaths,
  revealInHostFileManager,
} from './host/system.js';
import { createNativeTerminalPort } from './host/terminal.js';
import { createVmHostControls } from './host/vm-controls.js';
import { AccessibilityGuideWindowContent } from './ui/accessibility-guide.js';
import { NativeShellRoot, type NativeShellRootProps } from './ui/shell-root.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(HERE, '..');
const REPO_ROOT = resolve(HERE, '../../..');
const WINDOW_TITLE = 'YuzuOS Dev';

const report = (msg: string): void => console.error(`[yuzuos-stand] ${msg}`);

const KEY_ALIASES: Readonly<Record<string, string>> = {
  ' ': 'space',
  arrowleft: 'left',
  arrowright: 'right',
  arrowup: 'up',
  arrowdown: 'down',
  '~': '`',
  '{': '[',
  '}': ']',
};

function formatHostKeyEvent(ev: {
  readonly key?: string;
  readonly modifiers?: {
    readonly ctrl?: boolean;
    readonly alt?: boolean;
    readonly shift?: boolean;
    readonly cmd?: boolean;
  };
}): string | null {
  const raw = ev.key?.toLowerCase();
  if (!raw) return null;
  const key = KEY_ALIASES[raw] ?? raw;
  const m = ev.modifiers;
  return [m?.ctrl && 'ctrl', m?.alt && 'alt', m?.shift && 'shift', m?.cmd && 'super', key]
    .filter(Boolean)
    .join('-');
}

async function bootNativeStand(): Promise<void> {
  await setNativeProcessName('yuzuos-dev');
  if (process.env.YUZU_DEV_SERVER_URL) {
    void fetch(`${process.env.YUZU_DEV_SERVER_URL}/__yuzu_dev/register-pid`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid: process.pid }),
    }).catch(() => undefined);
  }
  installSkiaCanvas();
  const paths = resolveStandPaths();
  registerBundledNativeWallpapers(REPO_ROOT, join(paths.sandboxHostRoot, 'Pictures', 'Wallpapers'));
  let config = loadStandConfig(paths.configFile);
  const persistConfig = (patch: Partial<typeof config>): void => {
    config = { ...config, ...patch };
    saveStandConfig(paths.configFile, config);
  };

  const storeFor = (name: string) => createDiskStore(paths.stateDir, name);
  const fonts = loadBundledNativeFonts(REPO_ROOT);
  const contentHost = { ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST };

  let activeShell: DesktopShell | undefined;
  let activeParts: MockParts | undefined;
  let vmControlsRef: Awaited<ReturnType<typeof createVmHostControls>> | undefined;

  const fullscreenStart = process.argv.includes('--fullscreen');
  const win = openWindow(null, {
    title: WINDOW_TITLE,
    appName: WINDOW_TITLE,
    appId: 'com.kazumigx.yuzuos.dev',
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 620,
    fullscreen: fullscreenStart,
    fonts,
    onKeyDown: (ev) => {
      if (vmControlsRef?.handleHostKeyDown(ev)) return;
      const chord = formatHostKeyEvent(ev);
      if (chord) activeParts?.system.compositor.press(chord);
    },
    onKeyUp: (ev) => {
      const k = ev.key?.toLowerCase();
      if (k === 'meta' || k === 'alt' || k === 'control' || k === 'super') {
        activeParts?.system.compositor.release();
      }
    },
  });

  const iconPaths = resolveDesktopIconPaths(APP_ROOT);
  const linuxRgba =
    process.platform === 'linux' && iconPaths.linux
      ? await decodePngIconRgba(iconPaths.linux, 128)
      : undefined;
  void applyNativeAppIcon({
    paths: iconPaths,
    windowTitle: WINDOW_TITLE,
    linuxRgba,
  });

  const clipboard = {
    copy: (text: string) => {
      try {
        win.renderer.writeToClipboard(text);
      } catch (err) {
        report(`Clipboard write failed: ${String(err)}`);
      }
    },
    paste: (): string | null => {
      try {
        return win.renderer.readFromClipboard();
      } catch {
        return null;
      }
    },
  };

  const terminal = new TerminalSession(
    createNativeTerminalPort({
      sandboxHostRoot: paths.sandboxHostRoot,
      copy: clipboard.copy,
      paste: clipboard.paste,
      openLink: openExternalUrl,
    }),
    storeFor('terminal'),
  );

  const launchProgram = (appId: string, filePaths: readonly string[] = []): void => {
    activeShell?.open(appId);
    if (!activeParts || filePaths.length === 0) return;
    if (appId === 'editor') {
      for (const p of filePaths) void activeParts.editor.openPath(p);
    } else if (appId === 'viewer' && filePaths[0]) {
      void activeParts.viewer.openById(filePaths[0]);
    }
  };

  const filesStack = await createNativeFilesStack({
    paths,
    sandboxEnabled: config.sandboxEnabled,
    onSandboxChange: (enabled) => {
      persistConfig({ sandboxEnabled: enabled });
      vmControlsRef?.syncNativeMenu(enabled);
    },
    filesStore: storeFor('files'),
    onCopy: clipboard.copy,
    onLaunchApp: launchProgram,
    onOpenTerminal: (folder) => {
      terminal.folder = folder;
      activeShell?.open('terminal');
    },
    report,
  });

  const monitorBackend = createSystemMonitor({
    report: (err) => report(`System monitor: ${String(err)}`),
  });
  const battery = createHostBatteryValue();
  const hotPrograms = createHotProgramRegistry();

  let CurrentRoot: typeof NativeShellRoot = NativeShellRoot;
  let rootProps!: NativeShellRootProps;
  const renderRoot = (): void => {
    if (!win.open) return;
    win.render(React.createElement(CurrentRoot, rootProps));
  };

  const devClient = createDevHotClient({
    serverUrl: process.env.YUZU_DEV_SERVER_URL,
    onPatch: async (event) => {
      if (event.scope === 'program' && event.programId) {
        if (event.moduleUrl) {
          const mod = (await import(event.moduleUrl)) as {
            NativeShellRoot?: typeof NativeShellRoot;
          };
          if (mod.NativeShellRoot) {
            CurrentRoot = mod.NativeShellRoot;
            renderRoot();
          }
        }
        hotPrograms.bump(event.programId);
      } else if (event.scope === 'shell-ui' && event.moduleUrl) {
        const mod = (await import(event.moduleUrl)) as {
          NativeShellRoot?: typeof NativeShellRoot;
        };
        if (mod.NativeShellRoot) {
          CurrentRoot = mod.NativeShellRoot;
          renderRoot();
        }
      }
    },
  });

  const appBundlePath = resolve(APP_ROOT, 'dist/YuzuOS Dev.app');
  const appIconPath = iconPaths.linux ?? resolve(APP_ROOT, 'assets/yuzu.png');

  const vmControls = await createVmHostControls({
    window: win,
    windowTitle: WINDOW_TITLE,
    appBundlePath,
    appIconPath,
    initialHostBarVisible: config.showHostBar,
    onHostBarVisibleChange: (showHostBar) => {
      persistConfig({ showHostBar });
      vmControlsRef?.syncNativeMenu(filesStack.sandbox.state().enabled);
    },
    onToggleSandbox: () => {
      const next = !filesStack.sandbox.state().enabled;
      filesStack.sandbox.setEnabled(next);
    },
    onRevealSandbox: () => revealInHostFileManager(paths.sandboxHostRoot),
    onReloadUi: () => void devClient.requestReloadUi(),
    onRestartHost: () => void devClient.requestRestartHost(),
    onCapturedKeyChord: (chord) => activeParts?.system.compositor.press(chord) ?? false,
    onCapturedKeyRelease: () => activeParts?.system.compositor.release(),
    onCapturedGesture: (gesture) =>
      activeParts?.system.compositor.gesture(gesture as DesktopGesture),
    onScreenshot: () => {
      void captureNativeScreenshot(win.renderer, paths.sandboxHostRoot)
        .then((saved) =>
          win.renderer.notify({
            tag: 'yuzu-stand-screenshot',
            title: 'Screenshot Saved',
            body: saved,
          }),
        )
        .catch((err) => report(`Screenshot failed: ${String(err)}`));
    },
  });
  vmControlsRef = vmControls;
  vmControls.syncNativeMenu(filesStack.sandbox.state().enabled);

  // Dedicated compact macOS Always-On-Top floating window (`NSFloatingWindowLevel`) for
  // Accessibility setup so the drag zone stays ABOVE macOS System Settings and all apps.
  const GUIDE_TITLE = 'Allow Input Capture';
  let guideWindow: KgxWindow | null = null;
  let guideAutoClose: ReturnType<typeof setTimeout> | undefined;
  const syncFloatingGuide = (): void => {
    if (process.platform !== 'darwin') return;
    const st = vmControls.state();
    if (st.accessibilityGuideOpen) {
      if (!st.pointer.permissionRequired) {
        guideAutoClose ??= setTimeout(() => {
          guideAutoClose = undefined;
          vmControls.setAccessibilityGuideOpen(false);
        }, 1200);
      } else if (guideAutoClose !== undefined) {
        clearTimeout(guideAutoClose);
        guideAutoClose = undefined;
      }
      if (!guideWindow || !guideWindow.open) {
        const floating = openWindow(
          React.createElement(
            KgxUiProvider,
            { contentHost, design: mizu, mode: 'dark' },
            React.createElement(AccessibilityGuideWindowContent, {
              vm: vmControls,
              iconSrc: appIconPath,
            }),
          ),
          {
            title: GUIDE_TITLE,
            appName: WINDOW_TITLE,
            width: 472,
            height: 356,
            minWidth: 440,
            minHeight: 336,
            resizable: false,
            fonts,
          },
        );
        guideWindow = floating;
        void setMacWindowFloating(true, GUIDE_TITLE);
        floating.onClose(() => {
          if (guideWindow === floating) guideWindow = null;
          if (vmControls.state().accessibilityGuideOpen) {
            vmControls.setAccessibilityGuideOpen(false);
          }
        });
      } else {
        guideWindow.render(
          React.createElement(
            KgxUiProvider,
            { contentHost, design: mizu, mode: 'dark' },
            React.createElement(AccessibilityGuideWindowContent, {
              vm: vmControls,
              iconSrc: appIconPath,
            }),
          ),
        );
        void setMacWindowVisible(true, GUIDE_TITLE).then(() =>
          setMacWindowFloating(true, GUIDE_TITLE),
        );
      }
    } else {
      if (guideAutoClose !== undefined) {
        clearTimeout(guideAutoClose);
        guideAutoClose = undefined;
      }
      if (guideWindow?.open) {
        // Hide via AppKit `orderOut:` instead of closing the secondary runtime window mid-session
        // so its `CVDisplayLink` stops cleanly without triggering engine `window not found` logs.
        guideWindow.render(null);
        void setMacWindowVisible(false, GUIDE_TITLE);
      }
    }
  };
  const unsubGuide = vmControls.subscribe(syncFloatingGuide);
  syncFloatingGuide();

  let exiting = false;
  const shutdown = (exitProcess = false): void => {
    if (exiting) return;
    exiting = true;
    unsubGuide();
    if (guideAutoClose !== undefined) clearTimeout(guideAutoClose);
    if (guideWindow?.open) guideWindow.close();
    activeShell?.save();
    vmControls.dispose();
    devClient.dispose();
    battery.stop();
    void filesStack.dispose();
    if (win.open) win.close();
    if (exitProcess) {
      setTimeout(() => process.exit(0), 250).unref();
    }
  };

  rootProps = {
    contentHost,
    paths,
    appIconPath,
    sandbox: filesStack.sandbox,
    vm: vmControls,
    dev: devClient,
    files: filesStack.files,
    editorDisk: filesStack.editorDisk,
    terminal,
    monitorBackend,
    battery: battery.port,
    clipboard,
    hotPrograms,
    storeFor,
    onRevealSandbox: () => revealInHostFileManager(paths.sandboxHostRoot),
    onScreenshot: () => {
      void captureNativeScreenshot(win.renderer, paths.sandboxHostRoot).catch((err) =>
        report(`Screenshot failed: ${String(err)}`),
      );
    },
    onEnd: (how) => {
      if (how === 'shut-down' || how === 'log-out') shutdown();
      else if (how === 'restart' || how === 'restart-shell') void devClient.requestRestartHost();
    },
    onReady: (shell, parts) => {
      activeShell = shell;
      activeParts = parts;
    },
    onRegisterFontBytes: (bytes) => {
      try {
        win.renderer.registerFont(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      } catch {
        // Skip unsupported font bytes.
      }
    },
  };

  renderRoot();

  try {
    installQuitHook(() => shutdown(true), WINDOW_TITLE);
  } catch {
    // Non-macOS or AppKit hook already installed.
  }
  win.onClose(() => shutdown(false));
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => shutdown(true));
}

bootNativeStand().catch((error: unknown) => {
  report(error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exit(1);
});
