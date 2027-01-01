/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { openMovie, moviePoster } from '../services/photos/video.js';
import { isAbsolute, join } from 'node:path';
import { mediaBridgeOf } from '@kgx/yuzu-files';
import type { YuzuHost } from '@kgx/yuzu-host';
import { cacheFolder } from '../apps/folders.js';
import { createLinuxImageThumbPath } from '../services/photos/thumbs.js';

/** Pictures, films and documents of the person, with the dialogs of the system. */
export const mediaOf = ({ fs, dialogs }: YuzuHost) => {
  const thumbPath = createLinuxImageThumbPath(join(cacheFolder(process.env), 'thumbnails'));
  return {
    ...mediaBridgeOf(fs, {
      importLocal: async () => {
        const paths = await dialogs.openPaths({ files: true, multiple: true, prompt: 'Open' });
        return Promise.all(
          (paths ?? []).map(async (path) => ({
            name: path.slice(path.lastIndexOf('/') + 1),
            path,
            bytes: await fs.read(path),
          })),
        );
      },
      exportLocal: async (name, bytes) => {
        const path = await dialogs.savePath({
          title: 'Export',
          defaultName: name,
          defaultDirectory: fs.places.pictures,
        });
        if (path !== null) await fs.write(path, bytes);
      },
    }),
    thumbPath,
    openMovie,
    moviePoster,
    moviePath: (id: string) => (isAbsolute(id) ? id : undefined),
  };
};
