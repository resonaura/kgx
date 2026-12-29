/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Library, RunRecord } from '../programs/shortcuts/library/types.js';
import type { Port } from './ports.js';

export interface ShortcutsState {
  readonly library: Library;
  /** How far each of those is that run, from 0 to 1. */
  readonly running: ReadonlyMap<string, number>;
}

/** What the desktop needs of Shortcuts: what there is, and to run it. The program does the work. */
export interface ShortcutsPort extends Port<ShortcutsState> {
  /** The name that the program has here. */
  readonly app: string;
  readonly run: (
    id: string,
    with_?: { readonly files?: readonly string[]; readonly by?: RunRecord['by'] },
  ) => void;
  readonly stop: (id: string) => void;
  /** Shows the program, with this shortcut in its editor where one is named. */
  readonly open: (id?: string) => void;
}
