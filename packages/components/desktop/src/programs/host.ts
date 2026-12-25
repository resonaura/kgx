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
  /** Asks for glass behind these parts of the window. Left out where there is none to have. */
  readonly backdrop?: (parts: readonly Rect[]) => void;
}

/** What the settings program needs of the shell. */
export interface SettingsHost {
  readonly settings: SettingsPort;
  /** Sends a notification, to try one. */
  readonly notify: () => void;
}
