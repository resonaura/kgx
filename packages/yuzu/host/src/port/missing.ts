/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FsPlaces, FsService } from './fs.js';
import { MissingServiceError } from './services.js';

/** In the place of the files where a host has none: it says why, and every call fails with it. */
export function missingFs(places: FsPlaces, reason: string): FsService {
  const no = (): Promise<never> => Promise.reject(new MissingServiceError('fs', reason));
  return {
    support: { supported: false, reason },
    places,
    stat: no,
    list: no,
    read: no,
    readText: no,
    write: no,
    makeFolder: no,
    move: no,
    copy: no,
    compress: no,
    extract: no,
    tagged: no,
    setTags: no,
    remove: no,
    trash: no,
    trashed: no,
    restore: no,
    discard: no,
    emptyTrash: no,
    undo: no,
    space: no,
    watch: () => () => undefined,
  };
}
