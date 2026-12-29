/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import {
  ActionMenu,
  Box,
  ContextMenu,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  SearchField,
  Stack,
  Text,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { SIGNS } from '../icons.js';
import { chartKey } from '../live.js';
import type { Pill } from '../library/types.js';
import type { Chart, Listing, Quote } from '../market/types.js';
import { listsMenu, symbolMenu } from '../menus.js';
import type { StocksSession } from '../session.js';
import { NONE, PillField, priceWords, Spark, useLook, useMarket, useStocks } from './parts.js';

export const ROW = 54;
/** So far a press goes before it pulls. */
const PULLED = 5;
const HOVER = { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } };

const SymbolRow = React.memo(function SymbolRow({
  session,
  listing,
  quote,
  chart,
  unknown,
  pill,
  on,
  pulled,
  found,
  has,
}: {
  readonly session: StocksSession;
  readonly listing: Listing;
  readonly quote: Quote | undefined;
  readonly chart: Chart | undefined;
  readonly unknown: boolean;
  readonly pill: Pill;
  readonly on: boolean;
  readonly pulled: boolean;
  /** Among what was searched for, where it can be added. */
  readonly found: boolean;
  readonly has: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const { symbol, name, exchange } = listing;
  const add = t(has ? 'Remove from Watchlist' : 'Add to Watchlist');
  return (
    <ContextMenu
      aria-label={symbol}
      items={localizeMenu(symbolMenu(session, listing), localize)}
      style={{ layout: { width: pct(100) } }}
    >
      <Box
        role="option"
        tabIndex={-1}
        ariaSelected={on}
        ariaLabel={`${symbol}, ${name}, ${quote ? priceWords(system, quote.price, symbol) : t('Unavailable')}`}
        dataKind="stock"
        onPointerDownEvent={(event) => {
          if (event.button === 0 && !event.fromControl) session.open(symbol);
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            width: pct(100),
            height: px(ROW),
            padding: insets(0, 8, 0, 10),
          },
          corners: corners(10, 'superellipse', 1.4),
          material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
          states: on ? {} : HOVER,
          opacity: pulled ? 0.45 : 1,
        }}
      >
        <Stack gapPx={1} style={{ layout: { flexGrow: 1, width: px(0), minWidth: px(0) } }}>
          <Text size={13.5} weight={700} style={{ typography: { truncate: true } }}>
            {symbol}
          </Text>
          <Text size={11.5} tone="muted" style={{ typography: { truncate: true } }}>
            {found && exchange !== '' ? `${name} · ${exchange}` : name}
          </Text>
        </Stack>
        {!found && <Spark chart={chart} width={50} height={28} />}
        <Stack gapPx={3} style={{ layout: { alignItems: 'end', flexShrink: 0 } }}>
          <Text size={13} weight={600} style={{ typography: { tabularNums: true } }}>
            {quote ? priceWords(system, quote.price, symbol) : unknown ? NONE : ' '}
          </Text>
          {(quote || !found) && <PillField session={session} quote={quote} pill={pill} />}
        </Stack>
        {found && (
          <Pressable
            ariaLabel={`${add}: ${symbol}`}
            title={add}
            ariaPressed={has}
            onActivate={() => session.toggle(listing)}
            style={{ layout: { width: px(24), height: px(24), flexShrink: 0 } }}
          >
            <KgxIcon
              icon={has ? SIGNS.added : SIGNS.add}
              size={22}
              color={colorToken(has ? 'hueGreen' : 'accent')}
            />
          </Pressable>
        )}
      </Box>
    </ContextMenu>
  );
});

/** Where the row under the hand would go, as the symbol that comes after it. */
interface Pull {
  readonly symbol: string;
  readonly to: number;
}

function Rows({ session }: { readonly session: StocksSession }): React.ReactElement {
  const t = useTranslation();
  const { preferences } = useStocks(session);
  const { quotes, charts, unknown } = useMarket(session);
  const { query, found } = useLook(session);
  const looking = query.trim() !== '';
  const shown = session.shown();
  const listings = looking
    ? (found ?? [])
    : shown.flatMap((symbol) => session.listing(symbol) ?? { symbol, ...BARE });
  const [pull, setPull] = React.useState<Pull | null>(null);
  const press = React.useRef<{ symbol: string; at: number; y: number } | null>(null);
  const move = (event: HostSurfacePointerEvent): void => {
    const held = press.current;
    if (!held) return;
    const gone = event.clientY - held.y;
    if (!pull && Math.abs(gone) < PULLED) return;
    const over = held.at + Math.round(gone / ROW);
    const to = Math.max(0, Math.min(shown.length, over + (over > held.at ? 1 : 0)));
    if (pull?.to !== to) setPull({ symbol: held.symbol, to });
  };
  const drop = (keep: boolean): void => {
    press.current = null;
    if (pull && keep) session.move(pull.symbol, shown[pull.to] ?? null);
    setPull(null);
  };
  if (listings.length === 0)
    return (
      <Stack gapPx={4} style={{ layout: { padding: insets(18, 10) } }}>
        <Text size={13} weight={600} style={{ typography: { align: 'center' } }}>
          {t(looking ? (found ? 'No Results' : 'Loading') : 'No Symbols')}
        </Text>
        {(!looking || found) && (
          <Text size={12} tone="muted" style={{ typography: { align: 'center' } }}>
            {t(
              looking
                ? 'Check the spelling or try a new search.'
                : 'Search for a symbol to add it.',
            )}
          </Text>
        )}
      </Stack>
    );
  return (
    <Box
      role="listbox"
      ariaLabel={t('Stock symbols')}
      onPointerDownEvent={(event) => {
        if (event.button !== 0 || event.fromControl || looking) return;
        const at = Math.floor((event.clientY - event.rect.top) / ROW);
        const symbol = shown[at];
        if (symbol !== undefined) press.current = { symbol, at, y: event.clientY };
      }}
      onPointerMoveEvent={move}
      onPointerUpEvent={() => drop(true)}
      onPointerCancel={() => drop(false)}
      style={{ layout: { position: 'relative', width: pct(100) } }}
    >
      {listings.map((listing) => (
        <SymbolRow
          key={listing.symbol}
          session={session}
          listing={listing}
          quote={quotes[listing.symbol]}
          chart={charts[chartKey(listing.symbol, '1D')]}
          unknown={unknown.has(listing.symbol)}
          pill={preferences.pill}
          on={preferences.symbol === listing.symbol}
          pulled={pull?.symbol === listing.symbol}
          found={looking}
          has={session.list.symbols.includes(listing.symbol)}
        />
      ))}
      {pull && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(8), right: px(8), top: px(pull.to * ROW - 1) },
              height: px(2),
            },
            corners: corners(1),
            material: new SolidMaterial(colorToken('accent')),
            pointerEvents: 'none',
          }}
        />
      )}
    </Box>
  );
}
const BARE = { name: '', exchange: '', currency: 'USD', zone: 'America/New_York' } as const;

/** The search, the news of the market, and the list of symbols that is open. */
export function StocksSidebar({
  session,
}: {
  readonly session: StocksSession;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { preferences } = useStocks(session);
  const { query, searching, real } = useLook(session);
  const [open, setOpen] = React.useState(false);
  const news = preferences.symbol === null;
  const name = localize(session.list.name);
  return (
    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
      <Row style={{ layout: { padding: insets(2, 0, 8, 0), flexShrink: 0 } }}>
        <SearchField
          key={searching}
          autoFocus={searching > 0}
          aria-label={t('Search')}
          placeholder={t('Search')}
          value={query}
          onChange={(next) => session.search(next)}
        />
      </Row>
      {query.trim() === '' && (
        <>
          <Pressable
            ariaLabel={t('Business News')}
            ariaSelected={news}
            onActivate={() => session.open(null)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                width: pct(100),
                height: px(34),
                flexShrink: 0,
                padding: insets(0, 10),
              },
              corners: corners(9, 'superellipse', 1.4),
              material: new SolidMaterial(
                news ? colorToken('selectionHighlight') : transparentColor,
              ),
              states: news ? {} : HOVER,
            }}
          >
            <KgxIcon icon={SIGNS.news} size={17} color={colorToken('accent')} />
            <Text size={13} weight={600}>
              {t('Business News')}
            </Text>
          </Pressable>
          <Row style={{ layout: { padding: insets(8, 4, 2, 4), flexShrink: 0 } }}>
            <ActionMenu
              open={open}
              onOpenChange={setOpen}
              aria-label={t('Watchlist')}
              items={localizeMenu(listsMenu(session), localize)}
              trigger={
                <Pressable
                  ariaLabel={`${t('Watchlist')}: ${name}`}
                  ariaExpanded={open}
                  onActivate={() => setOpen(!open)}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      gap: px(3),
                      padding: insets(3, 6),
                    },
                    corners: corners(7, 'superellipse', 1.4),
                    material: new SolidMaterial(transparentColor),
                    states: HOVER,
                  }}
                >
                  <Text size={13} weight={700} tone="accent">
                    {name}
                  </Text>
                  <KgxIcon icon={SIGNS.down} size={15} color={colorToken('accent')} />
                </Pressable>
              }
            />
          </Row>
        </>
      )}
      <ScrollView
        ariaLabel={name}
        shadowSizePx={0}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Rows session={session} />
      </ScrollView>
      <Pressable
        ariaLabel={t(real ? 'Prices from Twelve Data' : 'Simulated prices')}
        onActivate={() => session.set({ dialog: { kind: 'settings' } })}
        style={{
          layout: { width: pct(100), padding: insets(7, 8), flexShrink: 0 },
          corners: corners(8, 'superellipse', 1.4),
          material: new SolidMaterial(transparentColor),
          states: HOVER,
        }}
      >
        <Stack gapPx={1}>
          <Text size={11.5} weight={600} tone="secondary">
            {t(real ? 'Prices from Twelve Data' : 'Simulated prices')}
          </Text>
          {!real && (
            <Text size={11.5} tone="accent">
              {t('Use real prices…')}
            </Text>
          )}
        </Stack>
      </Pressable>
    </Stack>
  );
}
