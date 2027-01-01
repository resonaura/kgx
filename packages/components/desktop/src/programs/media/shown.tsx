/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileEntry, FileSystemAdapter } from '@kgx/ui';
import { EntryArt } from './art/icon.js';
import { VolumeIcon } from './art/volume.js';
import type { MediaBridge } from './types.js';

/** The same disk, whose pictures, films, pages and texts look like what is in them. */
export function withThumbnails(
  disk: FileSystemAdapter,
  media: MediaBridge | undefined,
): FileSystemAdapter {
  const shown = (entry: FileEntry): FileEntry => {
    if (entry.type === 'directory') {
      if (entry.id === '/' || entry.id === 'volume' || entry.icon === 'hard-drive') {
        const root = entry.id === '/' || entry.id === 'volume';
        return {
          ...entry,
          name: root ? (media?.systemVolume ?? 'Yuzu HD') : entry.name,
          icon: (size) => <VolumeIcon size={size} design={root ? 'system' : 'external'} />,
        };
      }
      return entry;
    }
    if (typeof entry.icon === 'function' || typeof entry.icon === 'object') return entry;
    const local =
      !entry.inTrash && entry.cloudStatus !== 'cloud' && entry.cloudStatus !== 'downloading';
    return {
      ...entry,
      icon: (size) => (
        <EntryArt
          fileBytes={entry.size}
          id={entry.id}
          name={entry.name}
          size={size}
          revision={entry.modified}
          media={local ? media : undefined}
        />
      ),
    };
  };
  return {
    ...disk,
    list: async (folder, options) => {
      const { entries, path, ...rest } = await disk.list(folder, options);
      return {
        ...rest,
        path: path.map((item) => {
          const directory = shown(item);
          return directory.type === 'directory' ? directory : item;
        }),
        entries: entries.map(shown),
      };
    },
  };
}
