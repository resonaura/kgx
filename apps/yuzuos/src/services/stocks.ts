/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { createValue } from '@kgx/desktop';
import {
  firstStocks,
  Live,
  readStocks,
  simulatedMarket,
  twelveMarket,
  type StocksHost,
} from '@kgx/desktop/programs';
import type { StocksSource } from '@kgx/desktop/widgets';
import { createKeyringEntry, type KeyringEntryFactory } from '@kgx/platform-desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { stateFile } from '../apps/folders.js';
import { openStore } from './store.js';

export const stocksFile = (env: Env): string => join(dirname(stateFile(env)), 'stocks.json');

/** The key to real prices, in the keyring of the system and nowhere else. */
export function stocksKey(open: KeyringEntryFactory = createKeyringEntry): StocksHost['key'] {
  const entry = () => open('com.kazumigx.yuzuos', 'stocks/twelve');
  return {
    read: async () => (await entry()).getPassword(),
    keep: async (key) => {
      const one = await entry();
      if (key !== null) await one.setPassword(key);
      else if ((await one.getPassword()) !== null) await one.deleteCredential();
    },
  };
}

/** What the widget shows: the lists as the program left them, and prices of its own. */
export function stocksSource(
  env: Env,
  report: (error: unknown) => void,
  key: Pick<StocksHost['key'], 'read'> = stocksKey(),
): StocksSource {
  const file = openStore(stocksFile(env), report);
  const read = () => readStocks(file.load() ?? '') ?? firstStocks();
  const store = createValue(read());
  const live = new Live(simulatedMarket());
  let used: string | null = null;
  return {
    live,
    store,
    again: () => {
      store.set(read);
      key.read().then((now) => {
        if (now === used) return;
        used = now;
        live.use(now === null ? simulatedMarket() : twelveMarket({ key: now }));
      }, report);
    },
  };
}
