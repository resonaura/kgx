/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { MeterApp, meterMenus, MeterSession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { meterFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { startScreen } from '../../src/services/screen/start.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Digital Color Meter: ${String(error)}`);

export default defineProgram({
  start: ({ host }) => {
    const session = new MeterSession(
      startScreen(report, host.ipc),
      { copy: (text) => void host.clipboard.writeText(text).catch(report) },
      openStore(meterFile(process.env), report),
    );
    const stop = shareMenus(
      host.applicationMenu,
      () => meterMenus(session),
      [session.view.subscribe, session.screen.subscribe, session.reading.subscribe],
      report,
    );
    return { render: (window) => <MeterApp window={window} session={session} />, stop };
  },
});
