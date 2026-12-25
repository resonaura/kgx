/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, watch } from 'node:fs';
import { basename, join } from 'node:path';

/** Calls `listener` after the system tells of a change in the folder; returns unsubscribe. */
export function watchFolder(at: string, listener: () => void): () => void {
  // macOS tells of the folder itself too, by its own name, even that it was made a moment before
  // the watch. Only what lies inside tells such an event from one of an entry with the same name.
  const namesake = join(at, basename(at));
  let there = existsSync(namesake);
  const own = watch(at, { persistent: false }, (_, name) => {
    if (name === basename(at)) {
      const before = there;
      there = existsSync(namesake);
      if (!before && !there && existsSync(at)) return;
    }
    listener();
  });
  own.on('error', () => own.close());
  return () => own.close();
}
