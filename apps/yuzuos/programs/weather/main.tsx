/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { openWeather, WeatherApp, weatherMenus } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { stateFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Weather: ${String(error)}`);

export default defineProgram({
  start: ({ host }) => {
    const session = openWeather(
      openStore(join(dirname(stateFile(process.env)), 'weather.json'), report),
    );
    const stop = shareMenus(
      host.applicationMenu,
      () => weatherMenus(session),
      [session.state.subscribe],
      report,
    );
    return {
      render: (window) => <WeatherApp window={window} session={session} />,
      end: async () => {
        stop();
        session.dispose();
      },
    };
  },
});
