/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileEntry, FileSystemAdapter } from '@kgx/ui';
import { isDocument } from './preview.js';
import { FileThumbnail } from './thumbnails.js';
import { mediaKindOf, type MediaBridge } from './types.js';

/** The same disk, whose pictures, films, pages and texts look like what is in them. */
export function withThumbnails(
  disk: FileSystemAdapter,
  media: MediaBridge | undefined,
): FileSystemAdapter {
  if (!media) return disk;
  const shown = (entry: FileEntry): FileEntry =>
    entry.type !== 'file' ||
    entry.inTrash === true ||
    entry.icon !== undefined ||
    (mediaKindOf(entry.name) === 'other' && !isDocument(entry.name))
      ? entry
      : {
          ...entry,
          icon: (size: number) => (
            <FileThumbnail
              id={entry.id}
              name={entry.name}
              bridge={media}
              size={size}
              revision={entry.modified}
            />
          ),
        };
  return {
    ...disk,
    list: async (folder, options) => {
      const { entries, ...rest } = await disk.list(folder, options);
      return { ...rest, entries: entries.map(shown) };
    },
  };
}
