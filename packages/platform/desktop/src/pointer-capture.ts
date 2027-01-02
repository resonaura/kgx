/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rect } from '@kgx/platform-materials';
import { createMacEventTapDriver, type CapturedDesktopGesture } from './macos-tap.js';

export type PointerCaptureBackend =
  'macos-event-tap' | 'macos-quartz' | 'win32-hooks' | 'x11-grab' | 'none';

export interface PointerCaptureState {
  readonly supported: boolean;
  readonly captured: boolean;
  readonly backend: PointerCaptureBackend;
  readonly releaseHint: string;
  readonly capturesKeyboard: boolean;
  readonly capturesGestures: boolean;
  readonly permissionRequired: boolean;
}

export interface PointerCaptureOptions {
  /** Window title used to locate the native window on macOS / Windows. */
  readonly windowTitle?: string;
  /** Live predicate returning `false` when the host window loses focus (triggers auto-release). */
  readonly getIsActive?: () => boolean;
  /** Live predicate returning `true` when the host window is in fullscreen. */
  readonly getIsFullscreen?: () => boolean;
  /** Inset in logical points from the window edges when clamping the pointer. Defaults to `2`. */
  readonly insetPx?: number;
  /** Invoked when a captured key chord arrives while VM capture is active; return `true` to swallow. */
  readonly onCapturedKeyChord?: (chord: string) => boolean;
  /** Invoked when the modifier holding an active switcher chord (e.g. `Cmd+Tab`) is released. */
  readonly onCapturedKeyRelease?: () => void;
  /** Invoked when a captured multi-touch system gesture (Launchpad, Mission Control, Spaces) fires. */
  readonly onCapturedGesture?: (gesture: CapturedDesktopGesture) => void;
  /** When `true` on macOS and Accessibility isn't granted yet, trigger the OS prompt once on startup. */
  readonly promptPermissionOnInit?: boolean;
  /** Optional listener invoked whenever capture state changes. */
  readonly onStateChange?: (state: PointerCaptureState) => void;
}

export interface PointerCaptureController {
  readonly state: () => PointerCaptureState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly capture: () => boolean;
  readonly release: () => void;
  readonly toggle: () => boolean;
  readonly requestPermission: () => void;
  readonly dispose: () => void;
}

export interface ScreenRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Clamps a screen point strictly inside `rect` (shrunk by `insetPx`) for VM pointer confinement. */
export function clampPointToRect(
  point: { readonly x: number; readonly y: number },
  rect: ScreenRect,
  insetPx = 2,
): { readonly x: number; readonly y: number; readonly clamped: boolean } {
  const minX = Math.min(rect.left + insetPx, rect.right);
  const maxX = Math.max(minX, rect.right - insetPx);
  const minY = Math.min(rect.top + insetPx, rect.bottom);
  const maxY = Math.max(minY, rect.bottom - insetPx);
  const x = Math.min(maxX, Math.max(minX, point.x));
  const y = Math.min(maxY, Math.max(minY, point.y));
  return { x, y, clamped: x !== point.x || y !== point.y };
}

/** Converts a Cocoa bottom-left screen `NSRect` into Quartz top-left display coordinates. */
export function cocoaRectToQuartzRect(cocoaRect: Rect, primaryScreenHeight: number): ScreenRect {
  const left = cocoaRect.origin.x;
  const right = cocoaRect.origin.x + cocoaRect.size.width;
  const top = primaryScreenHeight - (cocoaRect.origin.y + cocoaRect.size.height);
  const bottom = primaryScreenHeight - cocoaRect.origin.y;
  return { left, top, right, bottom };
}

interface NativeCaptureDriver {
  readonly backend: PointerCaptureBackend;
  readonly capturesKeyboard: boolean;
  readonly capturesGestures: boolean;
  readonly permissionRequired: boolean;
  readonly refreshTrust?: () => {
    readonly backend: PointerCaptureBackend;
    readonly capturesKeyboard: boolean;
    readonly capturesGestures: boolean;
    readonly permissionRequired: boolean;
  };
  readonly requestPermission?: () => boolean | void;
  readonly start: () => boolean;
  readonly tick: () => boolean;
  readonly stop: () => void;
  readonly dispose: () => void;
}

const WIN_VK_NAMES: Readonly<Record<number, string>> = {
  0x09: 'tab',
  0x1b: 'escape',
  0x20: 'space',
  0x25: 'left',
  0x26: 'up',
  0x27: 'right',
  0x28: 'down',
  0x47: 'g',
  0x44: 'd',
  0x4c: 'l',
  0x51: 'q',
  0x57: 'w',
  0x72: 'f3',
  0x73: 'f4',
  0x7a: 'f11',
};

function createWindowsDriver(
  koffi: typeof import('koffi'),
  options: PointerCaptureOptions,
  onReleaseChord: () => void,
): NativeCaptureDriver | null {
  const user32 = koffi.load('user32.dll');
  const rectType = koffi.struct({
    left: 'long',
    top: 'long',
    right: 'long',
    bottom: 'long',
  });
  const pointType = koffi.struct({ x: 'long', y: 'long' });
  const kbdHookStruct = koffi.struct({
    vkCode: 'uint32',
    scanCode: 'uint32',
    flags: 'uint32',
    time: 'uint32',
    dwExtraInfo: 'uintptr',
  });
  const getActiveWindow = user32.func('void *GetActiveWindow(void)');
  const getClientRect = user32.func('bool GetClientRect(void *, void *)');
  const clientToScreen = user32.func('bool ClientToScreen(void *, void *)');
  const clipCursor = user32.func('bool ClipCursor(void *)');
  const getAsyncKeyState = user32.func('short GetAsyncKeyState(int)');
  const setHook = user32.func('void *SetWindowsHookExW(int, void *, void *, uint32)');
  const unhook = user32.func('bool UnhookWindowsHookEx(void *)');
  const callNext = user32.func('intptr CallNextHookEx(void *, int, uintptr, void *)');

  const WH_KEYBOARD_LL = 13;
  const WM_KEYDOWN = 0x0100;
  const WM_SYSKEYDOWN = 0x0104;
  const VK_CONTROL = 0x11;
  const VK_MENU = 0x12;
  const VK_SHIFT = 0x10;
  const VK_LWIN = 0x5b;
  const VK_RWIN = 0x5c;

  let hookHandle: unknown = null;
  let hookCb: unknown = null;

  const isDown = (vk: number): boolean => (getAsyncKeyState(vk) & 0x8000) !== 0;

  const installKeyboardHook = (): void => {
    if (hookHandle) return;
    const proto = koffi.proto('intptr KgxWinKbdHook(int nCode, uintptr wParam, void *lParam)');
    const cb = koffi.register((nCode: number, wParam: number, lParam: unknown): number => {
      if (nCode >= 0 && (wParam === WM_KEYDOWN || wParam === WM_SYSKEYDOWN)) {
        const info = koffi.decode(lParam, kbdHookStruct) as { vkCode: number };
        const ctrl = isDown(VK_CONTROL);
        const alt = isDown(VK_MENU);
        const shift = isDown(VK_SHIFT);
        const win = isDown(VK_LWIN) || isDown(VK_RWIN);
        if (ctrl && alt && (info.vkCode === 0x47 || info.vkCode === 0x1b)) {
          queueMicrotask(onReleaseChord);
          return 1;
        }
        if (info.vkCode === VK_LWIN || info.vkCode === VK_RWIN) {
          return 1;
        }
        const key = WIN_VK_NAMES[info.vkCode];
        if (key && (alt || win || ctrl)) {
          const chord = [ctrl && 'ctrl', alt && 'alt', shift && 'shift', win && 'super', key]
            .filter(Boolean)
            .join('-');
          const handled = options.onCapturedKeyChord?.(chord) ?? false;
          if (handled || (alt && key === 'tab') || (win && key === 'space')) return 1;
        }
      }
      return callNext(null, nCode, wParam, lParam) as number;
    }, koffi.pointer(proto));
    const h = setHook(WH_KEYBOARD_LL, cb, null, 0);
    if (h) {
      hookHandle = h;
      hookCb = cb;
    } else {
      koffi.unregister(cb);
    }
  };

  const removeKeyboardHook = (): void => {
    if (hookHandle) {
      try {
        unhook(hookHandle);
      } catch {
        // Ignore.
      }
      hookHandle = null;
    }
    if (hookCb) {
      try {
        koffi.unregister(hookCb as Parameters<typeof koffi.unregister>[0]);
      } catch {
        // Ignore.
      }
      hookCb = null;
    }
  };

  const applyClip = (): boolean => {
    if (options.getIsActive && !options.getIsActive()) return false;
    const hwnd = getActiveWindow();
    if (!hwnd) return false;
    const rc = koffi.alloc(rectType, 1);
    const tl = koffi.alloc(pointType, 1);
    const br = koffi.alloc(pointType, 1);
    try {
      if (!getClientRect(hwnd, rc)) return false;
      const decoded = koffi.decode(rc, rectType) as ScreenRect;
      koffi.encode(tl, pointType, { x: decoded.left, y: decoded.top });
      koffi.encode(br, pointType, { x: decoded.right, y: decoded.bottom });
      if (!clientToScreen(hwnd, tl) || !clientToScreen(hwnd, br)) return false;
      const p1 = koffi.decode(tl, pointType) as { x: number; y: number };
      const p2 = koffi.decode(br, pointType) as { x: number; y: number };
      const inset = options.insetPx ?? 2;
      koffi.encode(rc, rectType, {
        left: p1.x + inset,
        top: p1.y + inset,
        right: Math.max(p1.x + inset, p2.x - inset),
        bottom: Math.max(p1.y + inset, p2.y - inset),
      });
      return Boolean(clipCursor(rc));
    } finally {
      koffi.free(rc);
      koffi.free(tl);
      koffi.free(br);
    }
  };

  const stop = (): void => {
    removeKeyboardHook();
    try {
      clipCursor(null);
    } catch {
      // Best effort on shutdown.
    }
  };

  return {
    backend: 'win32-hooks',
    capturesKeyboard: true,
    capturesGestures: false,
    permissionRequired: false,
    start() {
      const ok = applyClip();
      if (ok) installKeyboardHook();
      return ok;
    },
    tick: applyClip,
    stop,
    dispose: stop,
  };
}

function createLinuxX11Driver(
  koffi: typeof import('koffi'),
  options: PointerCaptureOptions,
): NativeCaptureDriver | null {
  if (!process.env.DISPLAY) return null;
  const x11 = koffi.load('libX11.so.6');
  const openDisplay = x11.func('void *XOpenDisplay(const char *)');
  const closeDisplay = x11.func('int XCloseDisplay(void *)');
  const getInputFocus = x11.func('int XGetInputFocus(void *, ulong *, int *)');
  const grabPointer = x11.func(
    'int XGrabPointer(void *, ulong, int, uint, int, int, ulong, ulong, ulong)',
  );
  const ungrabPointer = x11.func('int XUngrabPointer(void *, ulong)');
  const grabKeyboard = x11.func('int XGrabKeyboard(void *, ulong, int, int, int, ulong)');
  const ungrabKeyboard = x11.func('int XUngrabKeyboard(void *, ulong)');
  const flush = x11.func('int XFlush(void *)');

  const display = openDisplay(null);
  if (!display) return null;

  const stop = (): void => {
    try {
      ungrabKeyboard(display, 0);
      ungrabPointer(display, 0);
      flush(display);
    } catch {
      // Ignore cleanup errors.
    }
  };

  return {
    backend: 'x11-grab',
    capturesKeyboard: true,
    capturesGestures: false,
    permissionRequired: false,
    start() {
      if (options.getIsActive && !options.getIsActive()) return false;
      const winBuf = [0];
      const revertBuf = [0];
      getInputFocus(display, winBuf, revertBuf);
      const win = winBuf[0] ?? 0;
      if (!win) return false;
      // GrabModeAsync = 1, CurrentTime = 0, confine_to = win
      const ptrOk = grabPointer(display, win, 1, 0, 1, 1, win, 0, 0) === 0;
      if (ptrOk) grabKeyboard(display, win, 1, 1, 1, 0);
      flush(display);
      return ptrOk;
    },
    tick() {
      return !options.getIsActive || options.getIsActive();
    },
    stop,
    dispose() {
      stop();
      try {
        closeDisplay(display);
      } catch {
        // Ignore close errors.
      }
    },
  };
}

/**
 * Creates a cross-platform VM-style input capture controller (mouse confinement + keyboard
 * shortcut interception + macOS trackpad system gesture interception).
 * Always auto-releases on `Ctrl+Option+G` / `Ctrl+Alt+G`, window blur, or process exit.
 */
export async function createPointerCapture(
  options: PointerCaptureOptions = {},
): Promise<PointerCaptureController> {
  const releaseHint = process.platform === 'darwin' ? 'Ctrl+Option+G' : 'Ctrl+Alt+G';
  let releaseRef = (): void => undefined;
  let driver: NativeCaptureDriver | null = null;
  try {
    const koffi = await import('koffi');
    if (process.platform === 'darwin') {
      driver = createMacEventTapDriver(koffi, {
        windowTitle: options.windowTitle,
        insetPx: options.insetPx ?? 2,
        getIsActive: options.getIsActive,
        getIsFullscreen: options.getIsFullscreen,
        onReleaseChord: () => releaseRef(),
        onCapturedKeyChord: options.onCapturedKeyChord,
        onCapturedKeyRelease: options.onCapturedKeyRelease,
        onCapturedGesture: options.onCapturedGesture,
      });
    } else if (process.platform === 'win32') {
      driver = createWindowsDriver(koffi, options, () => releaseRef());
    } else if (process.platform === 'linux') {
      driver = createLinuxX11Driver(koffi, options);
    }
  } catch {
    driver = null;
  }

  let current: PointerCaptureState = {
    supported: driver !== null,
    captured: false,
    backend: driver?.backend ?? 'none',
    releaseHint,
    capturesKeyboard: driver?.capturesKeyboard ?? false,
    capturesGestures: driver?.capturesGestures ?? false,
    permissionRequired: driver?.permissionRequired ?? false,
  };
  let timer: ReturnType<typeof setInterval> | undefined;
  let trustPoll: ReturnType<typeof setInterval> | undefined;
  let disposed = false;
  const listeners = new Set<() => void>();

  const emit = (next: PointerCaptureState): void => {
    if (
      current.captured === next.captured &&
      current.supported === next.supported &&
      current.backend === next.backend &&
      current.capturesKeyboard === next.capturesKeyboard &&
      current.capturesGestures === next.capturesGestures &&
      current.permissionRequired === next.permissionRequired
    ) {
      return;
    }
    current = next;
    options.onStateChange?.(next);
    for (const listener of Array.from(listeners)) listener();
  };

  const syncTrust = (): void => {
    if (!driver?.refreshTrust) return;
    const snap = driver.refreshTrust();
    emit({ ...current, ...snap });
    if (!snap.permissionRequired && trustPoll !== undefined) {
      clearInterval(trustPoll);
      trustPoll = undefined;
    }
  };

  if (driver?.permissionRequired) {
    if (options.promptPermissionOnInit) {
      driver.requestPermission?.();
      syncTrust();
    }
    if (current.permissionRequired) {
      trustPoll = setInterval(syncTrust, 1500);
    }
  }

  const release = (): void => {
    if (timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
    driver?.stop();
    if (current.captured) emit({ ...current, captured: false });
  };
  releaseRef = release;

  const capture = (): boolean => {
    if (disposed || !driver) return false;
    if (current.captured) return true;
    const ok = driver.start();
    syncTrust();
    if (!ok) return false;
    emit({ ...current, captured: true });
    // Event-tap/hook drivers confine synchronously; tick only refreshes window bounds & focus.
    const intervalMs = driver.backend === 'macos-quartz' ? 8 : 120;
    timer = setInterval(() => {
      syncTrust();
      if (!driver || !driver.tick()) release();
    }, intervalMs);
    return true;
  };

  const onExit = (): void => release();
  process.once('exit', onExit);

  return {
    state: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    capture,
    release,
    toggle: () => (current.captured ? (release(), false) : capture()),
    requestPermission: () => {
      driver?.requestPermission?.();
      syncTrust();
      if (current.permissionRequired && trustPoll === undefined) {
        trustPoll = setInterval(syncTrust, 1500);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (trustPoll !== undefined) {
        clearInterval(trustPoll);
        trustPoll = undefined;
      }
      process.off('exit', onExit);
      release();
      driver?.dispose();
      listeners.clear();
    },
  };
}
