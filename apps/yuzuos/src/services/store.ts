/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, readFileSync, renameSync, watch, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import type { StorePort } from '@kgx/desktop';

/** The arrangement in a file. It is whole at any time: a new one takes the place of the old. */
export function openStore(file: string, report: (message: string) => void): StorePort {
  return {
    load: () => {
      try {
        return readFileSync(file, 'utf8');
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
          report(`The last session is not read: ${String(error)}`);
        }
        return null;
      }
    },
    save: (text) => {
      try {
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
        writeFileSync(`${file}.new`, text, { mode: 0o600 });
        renameSync(`${file}.new`, file);
      } catch (error) {
        report(`The session is not saved: ${String(error)}`);
      }
    },
  };
}

/** Programs write in bursts, and one file takes the place of another in two steps. */
const SETTLED = 60;

/** The same for what several programs have in common: it tells when another has written. */
export function openShared(
  file: string,
  report: (message: string) => void,
): StorePort & { readonly watch: (changed: () => void) => () => void } {
  return {
    ...openStore(file, report),
    watch: (changed) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        // The folder is watched, for the file itself is another one after each change.
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
        const watcher = watch(dirname(file), (_, name) => {
          if (name !== null && name !== basename(file)) return;
          clearTimeout(timer);
          timer = setTimeout(changed, SETTLED);
        });
        watcher.on('error', (error) => report(`${file} is not watched: ${String(error)}`));
        // Nobody waits for it when the program ends.
        watcher.unref();
        return () => {
          clearTimeout(timer);
          watcher.close();
        };
      } catch (error) {
        report(`${file} is not watched: ${String(error)}`);
        return () => undefined;
      }
    },
  };
}
