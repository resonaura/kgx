/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { PrintApp, printMenus, PrintSession, splitLinks } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { printingOf } from '../../src/programs/printing.js';

const report = (error: unknown): void => console.error(`Print Center: ${String(error)}`);

export default defineProgram({
  start: ({ host, desktop, files }) => {
    const { desk, over } = printingOf(host, desktop, report);
    const session = new PrintSession(desk, {
      open: async () =>
        (await host.dialogs.openPaths({ files: true, multiple: true, prompt: 'Print' })) ?? [],
      read: (path) => host.fs.read(path),
    });
    const take = (given: readonly string[]): void => {
      const paths = splitLinks(given).files;
      if (paths.length > 0) session.attempt(() => session.printPaths(paths));
    };
    take(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => printMenus(session),
      [desk.port.subscribe, session.view.subscribe],
      report,
    );
    return {
      render: (window) => over(window, <PrintApp window={window} session={session} />),
      open: take,
      stop,
    };
  },
});
