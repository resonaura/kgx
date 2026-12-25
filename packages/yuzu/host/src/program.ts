/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';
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

export interface ProgramContext {
  readonly host: YuzuHost;
  readonly desktop: DesktopLook;
  /** The files that the person opened the program with. */
  readonly files: readonly string[];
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
  /** What is in its window. */
  readonly render: (window: { readonly width: number; readonly height: number }) => ReactNode;
  /** The person opens it again while it runs, perhaps with files. */
  readonly open?: (files: readonly string[]) => void;
  /**
   * Answers the search of the shell, for a program whose manifest has words for it. What is chosen
   * comes to `open` as `yuzu:found/<key>`; without an answer the query comes as `yuzu:search/<query>`.
   */
  readonly search?: (query: string) => Promise<readonly ProgramFound[]>;
  /** Saves what is not saved yet. The process ends once this is done. */
  readonly end?: () => Promise<void>;
}

/** What the built file of a bundle exports by default. */
export interface Program {
  readonly start: (context: ProgramContext) => RunningProgram | Promise<RunningProgram>;
}

export const defineProgram = (program: Program): Program => program;
