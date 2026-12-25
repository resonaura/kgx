/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rect } from '@kgx/spaces';
import type { WindowControlsProps } from '@kgx/ui';
import type { SettingsPort } from '../core/settings.js';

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
}

/** One secret in the place that the system has for them. The settings only write it. */
export interface Secret {
  readonly get: () => Promise<string | null>;
  /** Null forgets it. */
  readonly set: (text: string | null) => Promise<void>;
}

/** What the settings program needs of the shell. */
export interface SettingsHost {
  readonly settings: SettingsPort;
  /** Sends a notification, to try one. */
  readonly notify: () => void;
  /** Keeps the key of the assistant, null forgets it. */
  readonly keepKey?: Secret['set'] | undefined;
}
