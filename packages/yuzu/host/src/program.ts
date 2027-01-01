/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';
import type { AppHost } from '@kgx/app';
import type { Plain, YuzuHost } from './port/services.js';

/** The settings of the whole desktop, as the shell tells them. */
export interface DesktopLook {
  /** The same value until something changes. */
  readonly state: () => Plain;
  readonly subscribe: (listener: () => void) => () => void;
  /** Needs the permission `desktop`. */
  readonly change: (change: Plain) => Promise<void>;
  /**
   * Keeps the key of the assistant in the keyring; null forgets it. Needs the same permission, and
   * no program can read it back.
   */
  readonly keepKey: (key: string | null) => Promise<void>;
}

export interface SpaceRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Window control callbacks for a program that draws its own titlebar (CSD). */
export interface SpaceControls {
  readonly active?: boolean;
  readonly closeOnly?: boolean;
  readonly onClose?: () => void;
  readonly onMinimize?: () => void;
  readonly onZoom?: () => void;
  readonly zoomed?: boolean;
  readonly zoomMenu?: (close: () => void) => ReactNode;
}

export interface Space {
  readonly width: number;
  readonly height: number;
  /** Left out where the shell draws a title bar with the buttons around the program. */
  readonly controls?: SpaceControls;
  /** Asks for another size of what the program draws. */
  readonly resize?: (size: { readonly width: number; readonly height: number }) => void;
  /**
   * Files that the person drags have left the window: other programs can take them from here on.
   * Left out where they cannot leave it.
   */
  readonly dragFiles?: (paths: readonly string[]) => void;
  /** Asks for compositor glass behind these parts of the window. */
  readonly backdrop?: (parts: readonly SpaceRect[], look?: 'glass' | 'vibrancy') => void;
}

export interface ShownWindow {
  /** The clipboard, dialogs and the like, of this window. */
  readonly host: AppHost;
  readonly focus: () => void;
  readonly close: () => void;
  /** Calls `listener` once, when the window is closed. */
  readonly onClose: (listener: () => void) => () => void;
}

/** What is left out is as the manifest says. */
export interface WindowWish {
  readonly title?: string;
  readonly width?: number;
  readonly height?: number;
  /** Overrides whether the program draws its own titlebar (`client`) or leaves it to the shell (`server`). */
  readonly frame?: 'client' | 'server';
  /** Enables per-pixel alpha transparency for custom-shaped floating windows (e.g. Phone Mirror). */
  readonly transparent?: boolean;
  readonly render: (space: Space) => ReactNode;
}

export interface ProgramWindows {
  readonly open: (wish: WindowWish) => ShownWindow;
  /** Those that are open, the oldest first. */
  readonly all: () => readonly ShownWindow[];
}

export interface ProgramContext {
  /**
   * What belongs to a window, as the clipboard does, comes from the newest one. A program that
   * has many has to have one open by then.
   */
  readonly host: YuzuHost;
  readonly desktop: DesktopLook;
  readonly windows: ProgramWindows;
  /**
   * What the person opened the program with: paths and links. A program with many windows gets
   * this by `open` instead, and nothing here.
   */
  readonly files: readonly string[];
  /** The folder with what the bundle brings along, by its whole path. */
  readonly resources: string;
}

/** Something that a program found for a query. */
export interface ProgramFound {
  /** Names it for the program. */
  readonly key: string;
  readonly title: string;
  readonly detail?: string;
  /** Shown beside the list. */
  readonly text?: string;
}

/** A program that runs. */
export interface RunningProgram {
  /** What is in its window. Left out by a program that has `many` in its manifest. */
  readonly render?: (space: Space) => ReactNode;
  /**
   * The person opens it again while it runs, perhaps with files. A program with many windows is
   * asked for the first one in this way too.
   */
  readonly open?: (files: readonly string[]) => void;
  /**
   * Answers the search of the shell, for a program whose manifest has words for it. What is chosen
   * comes to `open` as `yuzu:found/<key>`; without an answer the query comes as `yuzu:search/<query>`.
   */
  readonly search?: (query: string) => Promise<readonly ProgramFound[]>;
  /**
   * Works on something that needs no window. The process goes on without one until this is false;
   * the end of the session does not wait for it.
   */
  readonly busy?: {
    readonly state: () => boolean;
    readonly subscribe: (listener: () => void) => () => void;
  };
  /** Saves what is not saved yet. The process ends once this is done. */
  readonly end?: () => Promise<void>;
}

/** What the built file of a bundle exports by default. */
export interface Program {
  readonly start: (context: ProgramContext) => RunningProgram | Promise<RunningProgram>;
}

export const defineProgram = (program: Program): Program => program;
