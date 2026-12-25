/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { CalculatorApp, calculatorMenus, openCalculator } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { openRates } from '@kgx/yuzu-search';
import { stateFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Calculator: ${String(error)}`);

export default defineProgram({
  start: ({ host }) => {
    const folder = dirname(stateFile(process.env));
    const session = openCalculator(
      {
        copy: (text) => void host.clipboard.writeText(text).catch(report),
        paste: () => host.clipboard.readText(),
        rates: openRates({ store: openStore(join(folder, 'calculator-rates.json'), report) }),
      },
      openStore(join(folder, 'calculator.json'), report),
    );
    const stop = shareMenus(
      host.applicationMenu,
      () => calculatorMenus(session),
      [session.kept.subscribe, session.work.subscribe],
      report,
    );
    return {
      render: (window) => <CalculatorApp window={window} session={session} />,
      end: async () => {
        stop();
        await session.end();
      },
    };
  },
});
