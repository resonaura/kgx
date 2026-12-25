/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '@kgx/desktop';
import type { Opening } from './files.js';

/** A file that a program has worked with. */
export interface RecentFile {
  readonly path: string;
  readonly when: number;
}

/** What was opened lately, by any program of the system. */
export interface Recents {
  /** The newest first. */
  readonly list: () => Promise<readonly RecentFile[]>;
  readonly add: (path: string, type: string, app: string) => Promise<void>;
  readonly subscribe: (listener: () => void) => () => void;
}

const MOST = 200;

/** Recents that are gone with the page. */
export function createFakeRecents(now: () => number = Date.now): Recents {
  const { state, set, subscribe } = createValue<readonly RecentFile[]>([]);
  return {
    list: () => Promise.resolve(state()),
    add: (path) => {
      const when = now();
      set((all) => [{ path, when }, ...all.filter((one) => one.path !== path)].slice(0, MOST));
      return Promise.resolve();
    },
    subscribe,
  };
}

/** Notes down every file that a program is started with. */
export function remembered(
  opening: Opening,
  recents: Recents,
  report: (message: string) => void,
): Opening {
  return {
    ...opening,
    open: async (app, files = []) => {
      await opening.open(app, files);
      // One after another, or the last one written would not be the last one opened.
      const note = async (): Promise<void> => {
        for (const file of files) await recents.add(file, await opening.typeOf(file), app);
      };
      note().catch((error: unknown) => report(`Recents: ${String(error)}`));
    },
  };
}
