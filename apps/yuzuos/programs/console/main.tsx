/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ConsoleApp, consoleMenus, ConsoleSession, linkTo } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { appIdOf } from '../../src/programs/names.js';
import { systemLogs } from '../../src/services/logs/port.js';

// What it says itself comes to its own list, so it has to be rare.
const report = (error: unknown): void => console.error(`Console: ${String(error)}`);

export default defineProgram({
  start: ({ host }) => {
    const session = new ConsoleSession(systemLogs(), {
      copy: (text) => void host.clipboard.writeText(text).catch(report),
      save: async (name, text) => {
        const path = await host.dialogs.savePath({
          title: 'Save',
          defaultName: name,
          defaultDirectory: host.fs.places.documents,
        });
        if (path !== null) await host.fs.write(path, new TextEncoder().encode(text));
      },
      reveal: (path) =>
        void host.registry.open(appIdOf('files'), [linkTo('reveal', path)]).catch(report),
    });
    session.start();
    const stop = shareMenus(
      host.applicationMenu,
      () => consoleMenus(session),
      [session.view.subscribe],
      report,
    );
    return {
      render: (window) => <ConsoleApp window={window} session={session} />,
      stop: () => {
        stop();
        session.stop();
      },
    };
  },
});
