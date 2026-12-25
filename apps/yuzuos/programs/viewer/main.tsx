/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { splitLinks, ViewerApp, viewerMenus, ViewerSession } from '@kgx/desktop/programs';
import { mediaBridgeOf } from '@kgx/yuzu-files';
import type { YuzuHost } from '@kgx/yuzu-host';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';

const report = (error: unknown): void => console.error(`Viewer: ${String(error)}`);

const mediaOf = ({ fs, dialogs }: YuzuHost) =>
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

export default defineProgram({
  start: ({ host, files }) => {
    const session = new ViewerSession(mediaOf(host));
    const take = (given: readonly string[]): void => {
      const [first] = splitLinks(given).files;
      if (first !== undefined) session.openById(first).catch(report);
    };
    take(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => viewerMenus(session),
      [session.view.subscribe],
      report,
    );
    return {
      render: (window) => <ViewerApp window={window} session={session} />,
      open: take,
      end: async () => {
        stop();
        await session.keep().catch(report);
      },
    };
  },
});
