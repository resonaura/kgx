/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DiskApp, diskMenus, DiskSession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { appIdOf } from '../../src/programs/names.js';
import { startStorage } from '../../src/services/storage/start.js';

const report = (error: unknown): void => console.error(`Disk Utility: ${String(error)}`);

export default defineProgram({
  start: ({ host, files }) => {
    const { port, stop } = startStorage(host.fs.places, report);
    const session = new DiskSession(port, {
      dialogs: host.dialogs,
      copy: (text) => void host.clipboard.writeText(text).catch(report),
      show: (path) => void host.registry.open(appIdOf('files'), [path]).catch(report),
    });
    const open = (given: readonly string[]): void => {
      for (const path of given) session.tryImage(path).catch(report);
    };
    open(files);
    const stopMenus = shareMenus(
      host.applicationMenu,
      () => diskMenus(session),
      [port.subscribe, session.view.subscribe],
      report,
    );
    return {
      render: (window) => <DiskApp window={window} session={session} />,
      open,
      stop: () => {
        // What is half done is not left alone: the service ends it by itself.
        session.stop();
        stopMenus();
        stop();
      },
    };
  },
});
