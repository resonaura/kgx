/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { splitLinks, ViewerApp, viewerMenus, ViewerSession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { signaturesFile } from '../../src/apps/folders.js';
import { mediaOf } from '../../src/host/media.js';
import { shareMenus } from '../../src/host/menus.js';
import { printingOf } from '../../src/programs/printing.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Viewer: ${String(error)}`);

export default defineProgram({
  start: ({ host, desktop, files }) => {
    const { desk, over } = printingOf(host, desktop, report);
    const session = new ViewerSession(
      { ...mediaOf(host), print: desk.ask },
      openStore(signaturesFile(process.env), report),
      desk.host.filters,
    );
    const take = (given: readonly string[]): void => {
      session.openFiles(splitLinks(given).files).catch(report);
    };
    take(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => viewerMenus(session),
      [session.view.subscribe],
      report,
    );
    return {
      render: (window) => over(window, <ViewerApp window={window} session={session} />),
      open: take,
      end: async () => {
        stop();
        await session.keep().catch(report);
      },
    };
  },
});
