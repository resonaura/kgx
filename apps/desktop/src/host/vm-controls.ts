/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import {
  createPointerCapture,
  openMacAccessibilitySettings,
  setMacWindowFloating,
  startMacFileDrag,
  type CapturedDesktopGesture,
  type PointerCaptureController,
  type PointerCaptureState,
} from '@kgx/platform-desktop';
import type { KgxWindow } from '@kgx/react';

export interface VmHostControlsState {
  readonly pointer: PointerCaptureState;
  readonly fullscreen: boolean;
  readonly hostBarVisible: boolean;
  readonly accessibilityGuideOpen: boolean;
  readonly platform: NodeJS.Platform;
  readonly arch: string;
}

export interface VmHostControlsController {
  readonly state: () => VmHostControlsState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly togglePointerCapture: () => boolean;
  readonly releasePointerCapture: () => void;
  readonly requestCapturePermission: () => void;
  readonly setAccessibilityGuideOpen: (open: boolean) => void;
  readonly openAccessibilitySettings: () => void;
  readonly startBundleDrag: () => Promise<boolean>;
  readonly revealAppBundle: () => void;
  readonly toggleFullscreen: () => void;
  readonly setHostBarVisible: (visible: boolean) => void;
  readonly handleHostKeyDown: (ev: {
    readonly key?: string;
    readonly modifiers?: {
      readonly ctrl?: boolean;
      readonly alt?: boolean;
      readonly cmd?: boolean;
      readonly shift?: boolean;
    };
  }) => boolean;
  readonly syncNativeMenu: (sandboxEnabled: boolean) => void;
  readonly dispose: () => void;
}

export async function createVmHostControls(options: {
  readonly window: KgxWindow;
  readonly windowTitle: string;
  readonly appBundlePath: string;
  readonly appIconPath?: string;
  readonly initialHostBarVisible: boolean;
  readonly onHostBarVisibleChange: (visible: boolean) => void;
  readonly onToggleSandbox: () => void;
  readonly onRevealSandbox: () => void;
  readonly onReloadUi: () => void;
  readonly onRestartHost: () => void;
  readonly onScreenshot: () => void;
  readonly onCapturedKeyChord?: (chord: string) => boolean;
  readonly onCapturedKeyRelease?: () => void;
  readonly onCapturedGesture?: (gesture: CapturedDesktopGesture) => void;
}): Promise<VmHostControlsController> {
  const { window, windowTitle, appBundlePath, appIconPath } = options;
  const pointer: PointerCaptureController = await createPointerCapture({
    windowTitle,
    getIsActive: () => window.renderer.isWindowActive(),
    getIsFullscreen: () => window.renderer.isWindowFullscreen(),
    promptPermissionOnInit: false,
    onCapturedKeyChord: options.onCapturedKeyChord,
    onCapturedKeyRelease: options.onCapturedKeyRelease,
    onCapturedGesture: options.onCapturedGesture,
  });

  let hostBarVisible = options.initialHostBarVisible;
  let fullscreen = window.renderer.isWindowFullscreen();
  let accessibilityGuideOpen = process.platform === 'darwin' && pointer.state().permissionRequired;
  const listeners = new Set<() => void>();

  const buildState = (): VmHostControlsState => ({
    pointer: pointer.state(),
    fullscreen,
    hostBarVisible,
    accessibilityGuideOpen,
    platform: process.platform,
    arch: process.arch,
  });

  let snapshot: VmHostControlsState = buildState();

  const emit = (): void => {
    snapshot = buildState();
    for (const fn of Array.from(listeners)) fn();
  };

  const unsubPointer = pointer.subscribe(() => {
    emit();
    if (snapshot.pointer.captured) {
      window.setTitle(
        `${windowTitle} — Input Captured (${snapshot.pointer.releaseHint} to release)`,
      );
    } else {
      window.setTitle(windowTitle);
    }
  });

  const pollFullscreen = setInterval(() => {
    const nowFull = window.renderer.isWindowFullscreen();
    if (nowFull !== fullscreen) {
      fullscreen = nowFull;
      emit();
    }
  }, 1000);

  const syncNativeMenu = (sandboxEnabled: boolean): void => {
    if (process.platform !== 'darwin') return;
    const captureLabel = pointer.state().captured
      ? 'Release Input Capture'
      : 'Capture Input (Mouse, Keyboard & Gestures)';
    const menu = [
      { type: 'role', role: 'appMenu' },
      {
        type: 'submenu',
        label: 'Machine',
        items: [
          {
            type: 'item',
            id: 'vm.capture',
            label: captureLabel,
            accelerator: 'Ctrl+Alt+G',
          },
          {
            type: 'item',
            id: 'vm.fullscreen',
            label: fullscreen ? 'Exit Full Screen' : 'Enter Full Screen',
            accelerator: 'Ctrl+Cmd+F',
          },
          { type: 'separator' },
          {
            type: 'item',
            id: 'vm.sandbox',
            label: sandboxEnabled
              ? 'Sandbox: Host Read-Only (Active)'
              : 'Sandbox: Disabled (Host Read/Write)',
          },
          {
            type: 'item',
            id: 'vm.reveal-sandbox',
            label: 'Reveal YuzuOS Sandbox in Finder',
          },
          { type: 'separator' },
          {
            type: 'item',
            id: 'vm.hostbar',
            label: hostBarVisible ? 'Hide VM Control Pill' : 'Show VM Control Pill',
            accelerator: 'Ctrl+Alt+B',
          },
          {
            type: 'item',
            id: 'vm.screenshot',
            label: 'Capture Window Screenshot',
            accelerator: 'Ctrl+Alt+S',
          },
        ],
      },
      {
        type: 'submenu',
        label: 'Dev Server',
        items: [
          {
            type: 'item',
            id: 'dev.reload-ui',
            label: 'Atomic Reload UI',
            accelerator: 'Ctrl+Alt+R',
          },
          {
            type: 'item',
            id: 'dev.restart-host',
            label: 'Restart Native Host',
          },
        ],
      },
      { type: 'role', role: 'windowMenu' },
    ];
    try {
      window.renderer.setApplicationMenu(JSON.stringify(menu));
    } catch {
      // Ignore if menu bar API is unavailable in headless/test mode.
    }
  };

  if (process.platform === 'darwin') {
    try {
      window.renderer.onApplicationMenu((id) => {
        if (id === 'vm.capture') pointer.toggle();
        else if (id === 'vm.fullscreen') {
          window.toggleFullscreen();
        } else if (id === 'vm.sandbox') {
          options.onToggleSandbox();
        } else if (id === 'vm.reveal-sandbox') {
          options.onRevealSandbox();
        } else if (id === 'vm.hostbar') {
          hostBarVisible = !hostBarVisible;
          options.onHostBarVisibleChange(hostBarVisible);
          emit();
        } else if (id === 'vm.screenshot') {
          options.onScreenshot();
        } else if (id === 'dev.reload-ui') {
          options.onReloadUi();
        } else if (id === 'dev.restart-host') {
          options.onRestartHost();
        }
      });
    } catch {
      // Non-macOS or unsupported build.
    }
  }

  return {
    state: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    togglePointerCapture: () => {
      if (process.platform === 'darwin' && pointer.state().permissionRequired) {
        accessibilityGuideOpen = true;
        emit();
        return false;
      }
      return pointer.toggle();
    },
    releasePointerCapture: () => pointer.release(),
    requestCapturePermission: () => {
      accessibilityGuideOpen = true;
      emit();
    },
    setAccessibilityGuideOpen: (open) => {
      if (accessibilityGuideOpen === open) return;
      accessibilityGuideOpen = open;
      emit();
    },
    openAccessibilitySettings: () => {
      openMacAccessibilitySettings();
      if (process.platform === 'darwin' && accessibilityGuideOpen) {
        setTimeout(() => void setMacWindowFloating(true, 'Allow Input Capture'), 350);
      }
    },
    startBundleDrag: async () => {
      const target = existsSync(appBundlePath) ? appBundlePath : process.execPath;
      return startMacFileDrag(target, {
        windowTitle: accessibilityGuideOpen ? 'Allow Input Capture' : windowTitle,
        iconPath: appIconPath,
        iconSize: 64,
      });
    },
    revealAppBundle: () => {
      if (process.platform !== 'darwin') return;
      const target = existsSync(appBundlePath) ? appBundlePath : process.execPath;
      spawn('open', ['-R', target], { detached: true, stdio: 'ignore' }).unref();
    },
    toggleFullscreen: () => {
      window.toggleFullscreen();
      setTimeout(() => {
        const nowFull = window.renderer.isWindowFullscreen();
        if (nowFull !== fullscreen) {
          fullscreen = nowFull;
          emit();
        }
      }, 150);
    },
    setHostBarVisible(visible) {
      if (hostBarVisible === visible) return;
      hostBarVisible = visible;
      options.onHostBarVisibleChange(visible);
      emit();
    },
    handleHostKeyDown(ev) {
      const m = ev.modifiers;
      const key = ev.key?.toLowerCase();
      // VM Release / Toggle Chord: Ctrl+Alt+G (cross-platform) or Ctrl+Option+Escape / Ctrl+Alt alone release
      if (m?.ctrl && m?.alt && key === 'g') {
        pointer.toggle();
        return true;
      }
      if (
        pointer.state().captured &&
        m?.ctrl &&
        m?.alt &&
        (key === 'escape' || key === 'alt' || key === 'control')
      ) {
        pointer.release();
        return true;
      }
      if (m?.ctrl && m?.alt && key === 'b') {
        hostBarVisible = !hostBarVisible;
        options.onHostBarVisibleChange(hostBarVisible);
        emit();
        return true;
      }
      if (m?.ctrl && m?.alt && key === 'r') {
        options.onReloadUi();
        return true;
      }
      if (m?.ctrl && m?.alt && key === 'f') {
        window.toggleFullscreen();
        return true;
      }
      return false;
    },
    syncNativeMenu,
    dispose() {
      clearInterval(pollFullscreen);
      unsubPointer();
      pointer.dispose();
      listeners.clear();
    },
  };
}
