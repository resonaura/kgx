/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Places and sizes count in points; the origin is the corner of the first screen. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Limits {
  readonly minWidth: number;
  readonly minHeight: number;
  readonly maxWidth?: number;
  readonly maxHeight?: number;
  /** Optional width/height ratio preserved when resizing (e.g. Phone Mirror). */
  readonly aspectRatio?: number;
}

/** The side or corner of a window in the hand: letters of the compass. */
export type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/**
 * A part of the screen that a window fills. `center` moves it without a new size; `part` is what
 * is left of another zone once the person has moved a side of it.
 */
export type Zone = FillZone | 'center' | 'part';

export type FillZone =
  | 'fill'
  | 'left'
  | 'right'
  | 'top'
  | 'bottom'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface Screen {
  readonly id: string;
  readonly name?: string;
  readonly frame: Rect;
  /** What the menu bar and a dock that stays take from it. */
  readonly insets: {
    readonly top: number;
    readonly bottom: number;
    readonly left: number;
    readonly right: number;
  };
  /** Pixels in a point. */
  readonly scale: number;
}

/** Windows side by side: one window, or a split of an area in two. */
export type Tile =
  | { readonly window: number }
  | {
      readonly axis: 'x' | 'y';
      /** What the first part takes, 0 to 1. */
      readonly ratio: number;
      readonly first: Tile;
      readonly second: Tile;
    };

/** The space of a window that is there on every desktop. */
export const EVERYWHERE = 'all';

export interface ModelWindow {
  readonly id: number;
  readonly app: string;
  readonly title: string;
  /** Where the window is, with its title bar. */
  readonly rect: Rect;
  /** Where it was before it was snapped, tiled or made full: its own place, to go back to. */
  readonly free: Rect;
  readonly zone: Zone | null;
  readonly space: string;
  readonly limits: Limits;
  readonly resizable: boolean;
  /** Stays free on a tiled desktop: dialogs, windows of one size, and what the person says. */
  readonly floating: boolean;
  readonly minimized: boolean;
  /** Stays in front of the windows that do not. */
  readonly above?: boolean;
  /** Belongs to another window, and goes where that goes. */
  readonly parent?: number;
  /** The desktop to return to from full screen. */
  readonly home?: string;
  /** Its place on a screen that has gone, and where it was put meanwhile. */
  readonly away?: { readonly screen: string; readonly free: Rect; readonly put: Rect };
}

export interface Space {
  readonly id: string;
  /** The person's name for it. */
  readonly name?: string;
  /** The screen it is on, or `ROW` where all screens change desktops together. */
  readonly row: string;
  /** `full` holds one window over the whole screen, or two in a split view. */
  readonly kind: 'desktop' | 'full';
  readonly tiled: boolean;
  /** The tiles of each screen, on a tiled desktop and in full screen. */
  readonly tiles: Readonly<Record<string, Tile>>;
  readonly wallpaper?: string;
  /** The screen it came from when that went. */
  readonly origin?: string;
}

/** The row of desktops that all screens share. */
export const ROW = 'shared';

export interface DesktopSettings {
  /** Each screen has desktops of its own. */
  readonly separate: boolean;
  /** Points between arranged windows, and around them. */
  readonly gap: number;
  /** Windows dragged to a side of the screen fill a part of it. */
  readonly edges: boolean;
  /** A window dragged to the menu bar fills the screen. */
  readonly bar: boolean;
  /** A key held during a drag offers parts of the screen all over it. */
  readonly held: boolean;
  /** Going to a program goes to a desktop that has a window of it. */
  readonly follow: boolean;
  /** Windows that are moved or resized stop for a moment at what is near. */
  readonly magnetic: boolean;
}

/** A window of the last session that its program has not opened again yet. */
export interface SavedWindow {
  readonly app: string;
  readonly title: string;
  readonly space: string;
  readonly rect: Rect;
  readonly free: Rect;
  readonly zone: Zone | null;
  readonly floating: boolean;
  readonly minimized: boolean;
  readonly full: boolean;
}

export interface DesktopState {
  /** The first one has the dock and new windows. */
  readonly screens: readonly Screen[];
  readonly spaces: readonly Space[];
  /** The space in view, by row. */
  readonly current: Readonly<Record<string, string>>;
  readonly windows: Readonly<Record<number, ModelWindow>>;
  /** From the back to the front. */
  readonly order: readonly number[];
  /** The window with the keyboard. A program can be in front without one. */
  readonly focused: number | null;
  /** The programs that run, the one in front first. */
  readonly apps: readonly string[];
  readonly hidden: readonly string[];
  /** The screen that the person last used. */
  readonly screen: string;
  /** Programs whose windows open on a desktop of their own, or on all. */
  readonly assigned: Readonly<Record<string, string>>;
  /** The windows are aside, to show the desktop. */
  readonly bare: boolean;
  readonly settings: DesktopSettings;
  readonly saved: readonly SavedWindow[];
  readonly nextSpace: number;
}
