/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, watch } from 'node:fs';
import { basename, join } from 'node:path';

/** Calls `listener` after the system tells of a change in the folder; returns unsubscribe. */
export function watchFolder(at: string, listener: () => void): () => void {
  const own = watch(at, { persistent: false }, (event, name) => {
    // macOS tells of the folder itself too, even that it was made a moment before the watch.
    const itself = event === 'change' && name === basename(at);
    if (!itself || existsSync(join(at, name))) listener();
  });
  own.on('error', () => own.close());
  return () => own.close();
}
