/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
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
