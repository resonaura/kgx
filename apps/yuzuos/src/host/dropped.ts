/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { openAsBlob } from 'node:fs';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { kindOf } from '@kgx/yuzu-host';

/** A file that was let go on a program. Its content stays on the disk until somebody reads it. */
export async function readFileHere(path: string): Promise<File> {
  // A folder would only fail once it is read, with words that tell nobody anything.
  if (!(await stat(path)).isFile()) throw new Error(`${basename(path)} is not a file.`);
  return new File([await openAsBlob(path)], basename(path), { type: kindOf(path) });
}
