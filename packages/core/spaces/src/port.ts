/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rect } from './types.js';

/** D-Bus application menu address advertised by a Wayland or X11 client window. */
export interface ClientAppMenu {
  readonly kind: 'dbusmenu' | 'gtk';
  readonly service: string;
  readonly path: string;
  readonly appPath?: string;
  readonly windowPath?: string;
}

/** How the compositor resolves client-side vs server-side decoration requests. */
export type DecorationPolicy = 'prefer-server' | 'force-server' | 'follow-client';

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
  /** The sizes its program allows. The same least and most size is a window of one size. */
  readonly minWidth?: number;
  readonly minHeight?: number;
  readonly maxWidth?: number;
  readonly maxHeight?: number;
  /**
   * Where the program lets through what is behind it, from the corner of the window. It asks for
   * that by `ext-background-effect-v1` or `org_kde_kwin_blur`; with which glass is for the shell.
   */
  readonly backdrop?: readonly Rect[];
  /** What it asks to have there, where the program and the shell are ours. */
  readonly backdropLook?: 'glass' | 'vibrancy';
  /** It asks to stay in front of the others. */
  readonly above?: boolean;
  /** A piece of paper on the desktop: never a tile, and its title is only its own to press. */
  readonly note?: boolean;
  /**
   * It asks to lie in a row with the others of its program that ask in the same `turn`, at this
   * place in it.
   */
  readonly row?: { readonly turn: number; readonly at: number };
  /** The window it belongs to, for a dialog. */
  readonly parent?: number;
  /** The X11 window id (XID) for XWayland windows, used by `com.canonical.AppMenu.Registrar`. */
  readonly x11WindowId?: number;
  /** D-Bus menu target advertised via `org_kde_kwin_appmenu` or X11 window properties. */
  readonly appMenu?: ClientAppMenu;
}

/** A screen in the window of the shell, in its points. */
export interface ScreenPlace {
  readonly id: string;
  readonly frame: Rect;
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

export type DesktopGesture =
  | { readonly type: 'begin' | 'end' | 'cancel' }
  | { readonly type: 'swipe'; readonly x: number; readonly y: number }
  | { readonly type: 'pinch'; readonly scale: number };

export type ShortcutEvent =
  | { readonly type: 'pressed'; readonly shortcut: string }
  /** The person let go of the modifiers of the last shortcut. */
  | { readonly type: 'released' };

/**
 * What a shell needs of a compositor. Commands about a window that is gone do nothing: its
 * program may have closed it meanwhile.
 */
export interface Compositor {
  gestures?(listener: (gesture: DesktopGesture) => void): () => void;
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
  /**
   * Where the screens lie in the window of the shell, the main one first. Programs then know them,
   * and fill the one they are on. Without any, the window is one screen.
   */
  readonly placeScreens?: (screens: readonly ScreenPlace[]) => void;
  /** Sets how server-side vs client-side window frames are negotiated with clients. */
  readonly setDecorationPolicy?: (policy: DecorationPolicy) => void;
  /** Keeps keys such as `alt-tab` for the shell, also while a program has the keyboard. */
  readonly shortcuts: (
    keys: readonly string[],
    listener: (event: ShortcutEvent) => void,
  ) => () => void;
  readonly stop: () => void;
}
