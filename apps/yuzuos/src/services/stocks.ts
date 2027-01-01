/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { createValue } from '@kgx/desktop';
import {
  firstStocks,
  Live,
  readStocks,
  openMarket,
  twelveMarket,
  type StocksHost,
} from '@kgx/desktop/programs';
import type { StocksSource } from '@kgx/desktop/widgets';
import type { KeyringEntryFactory } from '@kgx/platform-desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { stateFile } from '../apps/folders.js';
import { createYuzuKeyringEntry } from './access/keyring.js';
import { openStore } from './store.js';

export const stocksFile = (env: Env): string => join(dirname(stateFile(env)), 'stocks.json');

/** A key that a program has been given, in the native YuzuOS keychain and nowhere else. */
export function keyNamed(
  name: string,
  open: KeyringEntryFactory = createYuzuKeyringEntry,
): StocksHost['key'] {
  const entry = () => open('com.kazumigx.yuzuos', name);
  return {
    read: async () => (await entry()).getPassword(),
    keep: async (key) => {
      const one = await entry();
      if (key !== null) await one.setPassword(key);
      else if ((await one.getPassword()) !== null) await one.deleteCredential();
    },
  };
}

/** The key to real prices. */
export const stocksKey = (open?: KeyringEntryFactory): StocksHost['key'] =>
  keyNamed('stocks/twelve', open);

/** What the widget shows: the lists as the program left them, and prices of its own. */
export function stocksSource(
  env: Env,
  report: (error: unknown) => void,
  key: Pick<StocksHost['key'], 'read'> = stocksKey(),
): StocksSource {
  const file = openStore(stocksFile(env), report);
  const read = () => readStocks(file.load() ?? '') ?? firstStocks();
  const store = createValue(read());
  const live = new Live(openMarket());
  let used: string | null = null;
  return {
    live,
    store,
    again: () => {
      store.set(read);
      key.read().then((now) => {
        if (now === used) return;
        used = now;
        live.use(now === null ? openMarket() : twelveMarket({ key: now }));
      }, report);
    },
  };
}
