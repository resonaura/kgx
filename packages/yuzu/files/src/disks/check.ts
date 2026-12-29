/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorageWatch } from '@kgx/desktop';
import type { FsEntry, FsService } from '@kgx/yuzu-host';
import { filesIn } from './walk.js';

/** Reads each file to its end; it has to be as long as the disk says. */
export async function checkFiles(
  fs: FsService,
  roots: readonly { readonly name: string; readonly folder: string }[],
  { tell, signal }: StorageWatch,
): Promise<boolean> {
  let bad = 0;
  for (const { name, folder } of roots) {
    tell({ text: { text: 'Checking the files of “{name}”', values: { name } }, share: 0 });
    const files: FsEntry[] = [];
    for await (const file of filesIn(fs, folder, signal)) files.push(file);
    for (const [at, { path, size }] of files.entries()) {
      signal.throwIfAborted();
      const length = await fs.read(path).then(
        (bytes) => bytes.length,
        () => -1,
      );
      if (length < 0 || (size !== undefined && length !== size)) {
        bad += 1;
        tell({ text: { text: 'This file is damaged: {path}', values: { path } } });
      }
      if (at % 8 === 0) tell({ text: '', share: at / files.length });
    }
    const count = files.length;
    tell({ text: { text: 'Files that were read: {count}', values: { count } }, share: 1 });
  }
  return bad === 0;
}
