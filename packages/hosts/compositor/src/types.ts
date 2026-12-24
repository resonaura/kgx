/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';

/** The window of another program. Places and sizes count in the points of the shell. */
export interface ClientWindowState {
  readonly id: number;
  readonly kind: 'wayland' | 'x11';
  readonly title?: string;
  /** What the program calls itself: `app_id`, or the class of an X11 window. */
  readonly appId?: string;
  readonly x: number;
  readonly y: number;
  /** Zero until the program has drawn. */
  readonly width: number;
  readonly height: number;
  /** It has the keyboard. */
  readonly focused: boolean;
  readonly minimized: boolean;
  readonly maximized: boolean;
  readonly fullscreen: boolean;
  /** The program leaves the title bar to the shell. */
  readonly wantsFrame: boolean;
}

export interface CompositorState {
  /** For the `WAYLAND_DISPLAY` of programs, once the compositor runs. */
  readonly socket?: string;
  /** The number of the X11 display, once XWayland runs. */
  readonly display?: number;
  readonly error?: string;
  /** From the back to the front. */
  readonly windows: readonly ClientWindowState[];
}

export type ShortcutEvent =
  | { readonly type: 'pressed'; readonly shortcut: string }
  /** The person let go of the modifiers of the last shortcut. */
  | { readonly type: 'released' };

/** Commands about a window that is gone do nothing: its program may have closed it meanwhile. */
export interface Compositor {
  /** The same object until something changes. */
  readonly state: () => CompositorState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly place: (id: number, x: number, y: number) => void;
  /** Asks the program for a size. The state has it once the program has drawn it. */
  readonly resize: (id: number, width: number, height: number) => void;
  /** Brings a window to the front, also a minimised one, and gives it the keyboard. */
  readonly focus: (id: number) => void;
  /** The shell takes the keyboard. */
  readonly blur: (id: number) => void;
  /** Lets a window fill the whole screen, or gives it back its place. */
  readonly maximize: (id: number, on: boolean) => void;
  readonly minimize: (id: number) => void;
  readonly close: (id: number) => void;
  /** Keeps keys such as `alt-tab` for the shell, also while a program has the keyboard. */
  readonly shortcuts: (
    keys: readonly string[],
    listener: (event: ShortcutEvent) => void,
  ) => () => void;
  readonly stop: () => void;
  /** What a stand-in shows for a window, where there is no program to draw it. */
  readonly picture?: (id: number) => ReactNode;
}
