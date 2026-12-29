/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileSystemAdapter } from '@kgx/ui';
import type { EditorDisk } from '../programs/editor/index.js';
import type { MediaBridge } from '../programs/media/types.js';
import type { VfsBytes } from './dialogs.js';

/** Reads and writes files: on the disk of the page, or on the one that only pretends to be. */
export function bytesOf(
  disk: EditorDisk | undefined,
  media: MediaBridge,
  files: FileSystemAdapter,
): VfsBytes {
  return {
    read: (path) => (disk ? disk.read(path) : media.read(path)),
    write: async (path, bytes) => {
      if (disk) {
        await disk.write(path, bytes);
        return;
      }
      await media.write?.(path, bytes);
      const slash = path.lastIndexOf('/');
      if (slash > 0 && files.execute) {
        const parentId = path.slice(0, slash);
        const name = path.slice(slash + 1);
        await files
          .execute({ type: 'createFile', parentId, name }, new AbortController().signal)
          .catch(() => undefined);
      }
    },
  };
}
