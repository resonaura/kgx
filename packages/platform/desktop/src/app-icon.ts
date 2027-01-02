/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { appKitBridge, type Pointer } from '@kgx/platform-materials';

export interface AppIconPaths {
  /** macOS `.icns` icon path. */
  readonly macos?: string;
  /** Windows `.ico` icon path. */
  readonly windows?: string;
  /** Linux `.png` icon path. */
  readonly linux?: string;
}

export interface RgbaIconImage {
  readonly width: number;
  readonly height: number;
  /** Tightly packed RGBA8 pixel bytes (`width * height * 4`). */
  readonly data: Uint8Array;
}

export interface ApplyNativeAppIconOptions {
  readonly paths: AppIconPaths;
  /** Window title used to locate the target window on Windows (`FindWindowW`). */
  readonly windowTitle?: string;
  /** Decoded RGBA pixels from `paths.linux` (`yuzu.png`) for X11 `_NET_WM_ICON`. */
  readonly linuxRgba?: RgbaIconImage;
}

export type AppIconBackend = 'macos-appkit' | 'win32-icon' | 'x11-net-wm-icon' | 'none';

export interface ApplyNativeAppIconResult {
  readonly applied: boolean;
  readonly backend: AppIconBackend;
  readonly iconPath: string | null;
}

/** Selects the platform-appropriate icon file path (`.icns` on macOS, `.ico` on Windows, `.png` on Linux). */
export function selectPlatformIconPath(
  paths: AppIconPaths,
  platform: NodeJS.Platform = process.platform,
): string | null {
  if (platform === 'darwin') return paths.macos ?? paths.linux ?? null;
  if (platform === 'win32') return paths.windows ?? null;
  return paths.linux ?? null;
}

/**
 * Encodes tightly-packed RGBA8 pixels into the EWMH `_NET_WM_ICON` format:
 * `[width, height, ARGB32, ARGB32, ...]`.
 */
export function encodeNetWmIcon(image: RgbaIconImage): number[] {
  const { width, height, data } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid icon dimensions: ${width}x${height}`);
  }
  const pixelCount = width * height;
  if (data.length < pixelCount * 4) {
    throw new Error(
      `RGBA buffer too short: expected at least ${pixelCount * 4} bytes, got ${data.length}`,
    );
  }
  const out = Array.from<number>({ length: pixelCount + 2 });
  out[0] = width;
  out[1] = height;
  for (let i = 0; i < pixelCount; i++) {
    const off = i * 4;
    const r = data[off]!;
    const g = data[off + 1]!;
    const b = data[off + 2]!;
    const a = data[off + 3]!;
    out[i + 2] = ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
  }
  return out;
}

function applyMacIcon(koffi: typeof import('koffi'), iconPath: string): boolean {
  const bridge = appKitBridge(koffi);
  const objc = koffi.load('/usr/lib/libobjc.A.dylib');
  const sel = objc.func('void *sel_registerName(const char *)');
  const msgIdStr = objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'str']);
  const msgIdObj = objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'void *']);

  return bridge.withAutoreleasePool(() => {
    const nsPath: Pointer = msgIdStr(
      bridge.klass('NSString'),
      sel('stringWithUTF8String:'),
      iconPath,
    );
    if (!nsPath) return false;
    const allocated = bridge.id(bridge.klass('NSImage'), 'alloc');
    if (!allocated) return false;
    const image: Pointer = msgIdObj(allocated, sel('initWithContentsOfFile:'), nsPath);
    if (!image) return false;
    try {
      const app = bridge.id(bridge.klass('NSApplication'), 'sharedApplication');
      if (!app) return false;
      bridge.object(app, 'setApplicationIconImage:', image);
      return true;
    } finally {
      bridge.send(image, 'release');
    }
  });
}

function applyWindowsIcon(
  koffi: typeof import('koffi'),
  iconPath: string,
  windowTitle?: string,
): boolean {
  const user32 = koffi.load('user32.dll');
  const loadImageW = user32.func('void *LoadImageW(void *, str16, uint, int, int, uint)');
  const findWindowW = user32.func('void *FindWindowW(str16, str16)');
  const getActiveWindow = user32.func('void *GetActiveWindow(void)');
  const getForegroundWindow = user32.func('void *GetForegroundWindow(void)');
  const sendMessageW = user32.func('intptr SendMessageW(void *, uint, uintptr, void *)');

  const IMAGE_ICON = 1;
  const LR_LOADFROMFILE = 0x0010;
  const LR_DEFAULTSIZE = 0x0040;
  const WM_SETICON = 0x0080;
  const ICON_SMALL = 0;
  const ICON_BIG = 1;

  const hwnd =
    (windowTitle ? findWindowW(null, windowTitle) : null) ??
    getActiveWindow() ??
    getForegroundWindow();
  if (!hwnd) return false;

  const bigIcon = loadImageW(null, iconPath, IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE);
  const smallIcon = loadImageW(null, iconPath, IMAGE_ICON, 16, 16, LR_LOADFROMFILE);
  if (!bigIcon && !smallIcon) return false;

  if (bigIcon) sendMessageW(hwnd, WM_SETICON, ICON_BIG, bigIcon);
  if (smallIcon) sendMessageW(hwnd, WM_SETICON, ICON_SMALL, smallIcon);
  return true;
}

function applyLinuxX11Icon(koffi: typeof import('koffi'), image: RgbaIconImage): boolean {
  if (!process.env.DISPLAY) return false;
  const x11 = koffi.load('libX11.so.6');
  const openDisplay = x11.func('void *XOpenDisplay(const char *)');
  const closeDisplay = x11.func('int XCloseDisplay(void *)');
  const internAtom = x11.func('ulong XInternAtom(void *, const char *, int)');
  const getInputFocus = x11.func('int XGetInputFocus(void *, ulong *, int *)');
  const changeProperty = x11.func(
    'int XChangeProperty(void *, ulong, ulong, ulong, int, int, const ulong *, int)',
  );
  const flush = x11.func('int XFlush(void *)');

  const display = openDisplay(null);
  if (!display) return false;
  try {
    const winBuf = [0];
    const revertBuf = [0];
    getInputFocus(display, winBuf, revertBuf);
    const win = winBuf[0] ?? 0;
    if (!win) return false;

    const netWmIconAtom = internAtom(display, '_NET_WM_ICON', 0);
    const cardinalAtom = 6; // XA_CARDINAL
    const encoded = encodeNetWmIcon(image);
    changeProperty(display, win, netWmIconAtom, cardinalAtom, 32, 0, encoded, encoded.length);
    flush(display);
    return true;
  } finally {
    try {
      closeDisplay(display);
    } catch {
      // Ignore cleanup errors.
    }
  }
}

/**
 * Applies the native application/window icon at runtime using the OS-native icon format:
 * - macOS: `.icns` via AppKit `NSApplication.setApplicationIconImage:`
 * - Windows: `.ico` via `user32.dll` `LoadImageW` + `WM_SETICON` (big + small)
 * - Linux X11: `.png` RGBA pixels via EWMH `_NET_WM_ICON` (Wayland resolves via `.desktop` + `appId`)
 */
export async function applyNativeAppIcon(
  options: ApplyNativeAppIconOptions,
): Promise<ApplyNativeAppIconResult> {
  const iconPath = selectPlatformIconPath(options.paths);
  if (!iconPath || !existsSync(iconPath)) {
    return { applied: false, backend: 'none', iconPath };
  }
  try {
    const koffi = await import('koffi');
    if (process.platform === 'darwin') {
      const applied = applyMacIcon(koffi, iconPath);
      return { applied, backend: applied ? 'macos-appkit' : 'none', iconPath };
    }
    if (process.platform === 'win32') {
      const applied = applyWindowsIcon(koffi, iconPath, options.windowTitle);
      return { applied, backend: applied ? 'win32-icon' : 'none', iconPath };
    }
    if (process.platform === 'linux' && options.linuxRgba) {
      const applied = applyLinuxX11Icon(koffi, options.linuxRgba);
      return { applied, backend: applied ? 'x11-net-wm-icon' : 'none', iconPath };
    }
  } catch {
    // Non-fatal: headless mode or unsupported window system.
  }
  return { applied: false, backend: 'none', iconPath };
}

/**
 * Sets the OS kernel process name on Linux (`/proc/self/comm` via `prctl(PR_SET_NAME)`) so
 * `ps`, `top`, and Activity Monitor identify the process cleanly instead of generic `bun`.
 */
export async function setNativeProcessName(name: string): Promise<boolean> {
  if (process.platform !== 'linux') return false;
  try {
    const koffi = await import('koffi');
    const libc = koffi.load('libc.so.6');
    const prctl = libc.func('int prctl(int, const char *, ulong, ulong, ulong)');
    return prctl(15 /* PR_SET_NAME */, name.slice(0, 15), 0, 0, 0) === 0;
  } catch {
    return false;
  }
}
