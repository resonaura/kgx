/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mediaBridgeOf } from '@kgx/yuzu-files';
import type { YuzuHost } from '@kgx/yuzu-host';

/** Pictures, films and documents of the person, with the dialogs of the system. */
export const mediaOf = ({ fs, dialogs }: YuzuHost) =>
  mediaBridgeOf(fs, {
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
  });
