/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  followStocks,
  openStocks,
  StocksApp,
  stocksMenus,
  StocksSession,
} from '../../programs/stocks/index.js';
import type { WidgetProvider } from '../../widgets/sdk/types.js';
import { createStocksWidgetProvider } from '../../widgets/builtin/stocks.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import { useProgramWindow, type Props } from '../window.js';

const Stocks = React.memo(function Stocks({
  session,
  ...props
}: Props & { readonly session: StocksSession }) {
  return <StocksApp window={useProgramWindow(props)} session={session} />;
});

export function stocksGuest({ keep }: GuestHome): Guest & { readonly widget: WidgetProvider } {
  const page = createPageHost();
  // A page has no place for secrets: the key stays in this browser, as its other data do.
  const secret = keep('stocks-key');
  const session = new StocksSession(openStocks(keep('stocks')), {
    openLink: page.openLink,
    copy: page.copy,
    key: {
      read: async () => secret.load() || null,
      keep: async (key) => secret.save(key ?? ''),
    },
  });
  return {
    id: 'stocks',
    draw: (props) => <Stocks {...props} session={session} />,
    menus: () => stocksMenus(session),
    open: (links) => followStocks(session, links),
    end: () => void session.end(),
    widget: createStocksWidgetProvider(session),
  };
}
