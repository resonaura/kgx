/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rect } from '@kgx/spaces';
import type { WindowControlsProps } from '@kgx/ui';
import type { BluetoothPort, DisplaysPort, WifiPort } from '../core/ports.js';
import type { SettingsPort } from '../core/settings.js';
import type { CustomWallpaperRecord } from '../core/wallpapers.js';
import type { ShortcutManager } from '../shortcuts/manager.js';

/**
 * A window as the program in it knows it. In a page the mock system stands behind it; on a
 * computer each program is a process of its own and this is its real window.
 */
export interface ProgramWindow {
  readonly width: number;
  readonly height: number;
  /** Left out where the shell draws a title bar with the buttons around the program. */
  readonly controls?: WindowControlsProps;
  /** Asks for another size of what the program draws. Left out where only the person can change it. */
  readonly resize?: (size: { readonly width: number; readonly height: number }) => void;
  /**
   * Asks for glass behind these parts of the window. Left out where there is none to have. The look is that of
   * the desktop unless the program has a wish of its own.
   */
  readonly backdrop?: (parts: readonly Rect[], look?: 'glass' | 'vibrancy') => void;
  /**
   * Enables OS-level DRM / content protection on this window so screenshots, screen recordings,
   * and wireless display casting redact its pixels (e.g., while viewing unlocked Hidden photos).
   */
  readonly setContentProtected?: (protectedContent: boolean) => void;
}

/** One secret in the place that the system has for them. The settings only write it. */
export interface Secret {
  readonly get: () => Promise<string | null>;
  /** Null forgets it. */
  readonly set: (text: string | null) => Promise<void>;
}

/** Host-provided hooks for importing custom photos and browsing Linux/VFS wallpaper folders. */
export interface WallpaperHostPort {
  /** Opens a local or portal photo picker and returns ready-to-register custom wallpapers. */
  readonly pickPhotos?: () => Promise<readonly CustomWallpaperRecord[]>;
  /** Opens a folder picker to register an extra wallpaper directory (e.g. `~/Pictures/Wallpapers`). */
  readonly pickFolder?: () => Promise<string | null>;
  /** Ordered list of XDG/system wallpaper directories scanned by this host. */
  readonly searchPaths?: readonly string[];
}

/** What the settings program needs of the shell. */
export interface SettingsHost {
  /** Puts a text on the clipboard. */
  readonly copy?: (text: string) => void;
  /** For a program of its own, which has no shell around it. */
  readonly wifi?: WifiPort;
  readonly bluetooth?: BluetoothPort;
  readonly displays?: DisplaysPort;
  readonly settings: SettingsPort;
  /** Sends a notification, to try one. */
  readonly notify: () => void;
  /** Keeps the key of the assistant, null forgets it. */
  readonly keepKey?: Secret['set'] | undefined;
  /** Optional photo/folder import and Linux XDG path reporting for the Wallpaper pane. */
  readonly wallpapers?: WallpaperHostPort | undefined;
  /** Optional Global Hotkey Manager bound to Settings -> Keyboard -> Keyboard Shortcuts. */
  readonly shortcuts?: ShortcutManager | undefined;
}
