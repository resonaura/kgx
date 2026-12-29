/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Box, Row, SidebarLayout, WindowControls, WINDOW_LIGHTS_INSET } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, MenuTool, Tool, Tools } from '../tools.js';
import { SIGNS } from './icons.js';
import { RANGES } from './market/types.js';
import { inLists, startSearch } from './menus.js';
import type { StocksSession } from './session.js';
import { StocksDialogs } from './view/dialogs.js';
import { useLook, useStocks } from './view/parts.js';
import { StocksSidebar } from './view/sidebar.js';
import { Stage } from './view/stage.js';

const SIDEBAR = 276;
/** What the chart and the figures need. */
const BODY = 420;

function windowKeys(session: StocksSession, event: HostKeyEvent): boolean {
  const { symbol, range } = session.library.preferences;
  const { query } = session.view.state();
  if (event.metaKey || event.ctrlKey) {
    if (event.altKey) return false;
    const key = event.key.toLowerCase();
    if (key === 'f') startSearch(session);
    else if (key === 'r') session.live.refresh();
    else if (key === '1') session.open(null);
    else if (key === ',') session.set({ dialog: { kind: 'settings' } });
    else if (key === ']') session.turnList(1);
    else if (key === '[') session.turnList(-1);
    else if (key === 'n' && event.shiftKey) session.set({ dialog: { kind: 'list', list: null } });
    else return false;
    return true;
  }
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp': {
      const row = [null, ...session.shown()];
      const next = row[row.indexOf(symbol) + (event.key === 'ArrowDown' ? 1 : -1)];
      if (next !== undefined) session.open(next);
      return true;
    }
    case 'ArrowLeft':
    case 'ArrowRight': {
      const next = RANGES[RANGES.indexOf(range) + (event.key === 'ArrowRight' ? 1 : -1)];
      if (next) session.range(next);
      return true;
    }
    case 'Backspace':
    case 'Delete':
      if (symbol === null || !session.has(symbol)) return false;
      session.remove(symbol);
      return true;
    case 'Escape':
      if (query === '') return false;
      session.search('');
      return true;
    default:
      return false;
  }
}

/** Prices of shares, funds, indexes and currencies, and what became of them. */
export function StocksApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: StocksSession;
}): React.ReactElement {
  const t = useTranslation();
  const { preferences } = useStocks(session);
  const { dialog } = useLook(session);
  React.useEffect(session.watch, [session]);

  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow]);
  const sidebar = narrow ? aside : preferences.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  // A dialog that is gone leaves the keys to the window.
  const field = dialog !== null;
  const fields = React.useRef({ open: field, ended: 0 });
  if (fields.current.open !== field)
    fields.current = { open: field, ended: fields.current.ended + (field ? 0 : 1) };
  const ground = useWindowKeys(window, String(fields.current.ended));

  const { controls } = window;
  const buttons = controls && <WindowControls {...controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.prefer({ sidebar: !sidebar }))}
    />
  );
  const { symbol } = preferences;
  const listing = symbol === null ? undefined : session.listing(symbol);
  const width = window.width - (sidebar ? SIDEBAR : 0);

  return (
    <Box
      boxRef={ground}
      dataKind="stocks-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!windowKeys(session, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        layout: { position: 'relative', width: pct(100), height: pct(100), overflow: 'hidden' },
      }}
    >
      <SidebarLayout
        collapses={false}
        style={BARE}
        height={window.height}
        {...(sidebar
          ? {
              sidebar: {
                width: SIDEBAR,
                ariaLabel: t('Watchlist'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: <StocksSidebar session={session} />,
              },
            }
          : {})}
      >
        <Box
          style={{
            layout: { ...column.layout, position: 'relative', flexGrow: 1, width: pct(100) },
          }}
        >
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                width: pct(100),
                height: px(HEADER),
                flexShrink: 0,
                padding: insets(0, 14, 0, sidebar ? 18 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            <Box style={{ layout: { flexGrow: 1 } }} />
            {listing && (
              <Tools>
                <MenuTool
                  label={t('Add to Watchlist')}
                  icon={session.has(listing.symbol) ? SIGNS.added : SIGNS.add}
                  items={inLists(session, listing)}
                />
              </Tools>
            )}
            <Tools>
              <Tool
                label={t('Refresh')}
                icon={SIGNS.again}
                keys="Meta+R"
                action={() => session.live.refresh()}
              />
            </Tools>
          </Box>
          <Stage session={session} width={width} height={window.height - HEADER} />
        </Box>
      </SidebarLayout>
      <StocksDialogs session={session} />
    </Box>
  );
}
