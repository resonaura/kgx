/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  firstStocks,
  followStocks,
  openStocks,
  splitLinks,
  StocksApp,
  stocksMenus,
  StocksSession,
} from '@kgx/desktop/programs';
import { createAppWidgetBridge, STOCKS_WIDGET } from '@kgx/desktop/widgets';
import type { Plain } from '@kgx/yuzu-host';
import { defineProgram } from '@kgx/yuzu-host/program';
import { shareMenus } from '../../src/host/menus.js';
import { openLink } from '../../src/services/links.js';
import { stocksFile, stocksKey } from '../../src/services/stocks.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Stocks: ${String(error)}`);

export default defineProgram({
  start: ({ host, files }) => {
    const { associations, registry } = host;
    const store = openStocks(openStore(stocksFile(process.env), report), firstStocks);
    // Upgrade an untouched empty watchlist left by an earlier build to real default tickers.
    const current = store.state();
    if (
      current.lists.length === 1 &&
      current.lists[0]?.symbols.length === 0 &&
      Object.keys(current.listings).length === 0
    ) {
      store.set(() => firstStocks());
    }
    const session = new StocksSession(
      store,
      {
        openLink: (url) => openLink(url, report, { associations, registry }),
        copy: (text) => void host.clipboard.writeText(text).catch(report),
        key: stocksKey(),
      },
    );
    const take = (given: readonly string[]): void => followStocks(session, splitLinks(given).links);
    take(files);
    const stop = shareMenus(
      host.applicationMenu,
      () => stocksMenus(session),
      [session.store.subscribe, session.view.subscribe],
      report,
    );
    const widgets = createAppWidgetBridge({
      ipc: {
        send: (to, topic, data) => host.ipc.send(to, topic, data as Plain),
        on: (topic, listener) => host.ipc.on(topic, listener),
      },
    });
    // The lists and the key are kept first, then the widget reads them again.
    let shown = '';
    let later: ReturnType<typeof setTimeout> | undefined;
    const push = (): void => {
      const { lists, preferences } = session.library;
      const now = JSON.stringify([lists, preferences.list, session.view.state().real]);
      if (now === shown) return;
      shown = now;
      clearTimeout(later);
      later = setTimeout(() => void widgets.reloadTimelines(STOCKS_WIDGET).catch(report), 600);
    };
    const stops = [session.store.subscribe(push), session.view.subscribe(push)];
    return {
      render: (window) => <StocksApp window={window} session={session} />,
      open: take,
      end: async () => {
        clearTimeout(later);
        for (const end of stops) end();
        widgets.dispose();
        stop();
        await session.end();
      },
    };
  },
});
