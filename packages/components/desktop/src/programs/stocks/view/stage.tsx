/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { phraseWords } from '../../../locale/phrase.js';
import { chartKey } from '../live.js';
import { isReal } from '../market/open.js';
import { RANGES, type Listing, type Phase, type Quote, type Range } from '../market/types.js';
import { RANGE_NAMES } from '../names.js';
import type { StocksSession } from '../session.js';
import { PriceChart } from './chart.js';
import { News } from './news.js';
import {
  NONE,
  percentWords,
  priceWords,
  shortWords,
  signedWords,
  useLook,
  useMarket,
  useStocks,
  wayOf,
} from './parts.js';

const PAD = 20;
const PHASES: Readonly<Record<Phase, Message>> = {
  pre: 'Pre-Market',
  open: 'Market Open',
  after: 'After Hours',
  closed: 'Market Closed',
};

function Change({
  symbol,
  change,
  before,
  size,
}: {
  readonly symbol: string;
  readonly change: number;
  readonly before: number;
  readonly size: number;
}): React.ReactElement {
  const system = useSystemTimeLocale();
  return (
    <Text
      size={size}
      weight={600}
      style={{ typography: { tabularNums: true, color: colorToken(wayOf(change)) } }}
    >
      {`${signedWords(system, change, before, symbol)} (${percentWords(system, change / before)})`}
    </Text>
  );
}

function Head({
  listing,
  quote,
  simulated,
}: {
  readonly listing: Listing;
  readonly quote: Quote | undefined;
  readonly simulated: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const chip = (text: string): React.ReactElement => (
    <Box
      style={{
        layout: { padding: insets(3, 9) },
        corners: corners(99, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.07)),
      }}
    >
      <Text size={11.5} weight={600} tone="secondary">
        {text}
      </Text>
    </Box>
  );
  return (
    <Stack gapPx={6}>
      <Row gapPx={10} align="end" wrap>
        <Text size={28} weight={700} role="heading">
          {listing.symbol}
        </Text>
        <Text
          size={15}
          weight={500}
          tone="secondary"
          style={{ layout: { padding: insets(0, 0, 4, 0) } }}
        >
          {listing.name}
        </Text>
      </Row>
      <Row gapPx={12} align="end" wrap>
        <Text size={24} weight={700} style={{ typography: { tabularNums: true } }}>
          {quote ? priceWords(system, quote.price, quote.symbol) : NONE}
        </Text>
        {quote && (
          <Change
            symbol={quote.symbol}
            change={quote.price - quote.before}
            before={quote.before}
            size={16}
          />
        )}
        {quote?.outside != null && (
          <Row gapPx={6} align="center" style={{ layout: { padding: insets(0, 0, 3, 0) } }}>
            <Text size={12} weight={600} tone="muted">
              {t(quote.phase === 'pre' ? 'Pre-Market' : 'After Hours')}
            </Text>
            <Text size={12.5} weight={600} style={{ typography: { tabularNums: true } }}>
              {priceWords(system, quote.outside)}
            </Text>
            <Change
              symbol={quote.symbol}
              change={quote.outside - quote.price}
              before={quote.price}
              size={12}
            />
          </Row>
        )}
      </Row>
      <Row gapPx={6} wrap>
        {quote &&
          chip(
            quote.phase === 'open'
              ? t(PHASES.open)
              : `${t(PHASES[quote.phase])} · ${formatMoment(system, quote.at, {
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                })}`,
          )}
        {listing.exchange !== '' && chip(`${listing.exchange} · ${listing.currency}`)}
        {simulated && chip(t('Simulated prices'))}
      </Row>
    </Stack>
  );
}

function Ranges({
  range,
  onChange,
}: {
  readonly range: Range;
  readonly onChange: (range: Range) => void;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Row gapPx={2} wrap role="tablist" ariaLabel={t('Time Range')}>
      {RANGES.map((one) => (
        <Pressable
          key={one}
          role="tab"
          ariaSelected={one === range}
          ariaLabel={t(RANGE_NAMES[one][1])}
          title={t(RANGE_NAMES[one][1])}
          onActivate={() => onChange(one)}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: px(26),
              minWidth: px(38),
              padding: insets(0, 9),
            },
            corners: corners(99, 'round'),
            material: new SolidMaterial(
              one === range ? colorToken('textPrimary', 0.12) : transparentColor,
            ),
            states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
          }}
        >
          <Text size={12} weight={700} tone={one === range ? 'primary' : 'muted'}>
            {t(RANGE_NAMES[one][0])}
          </Text>
        </Pressable>
      ))}
    </Row>
  );
}

/** The figures of the day and of the year, three under each other. */
function Figures({
  quote,
  width,
}: {
  readonly quote: Quote;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const price = (value: number | null): string =>
    value === null ? NONE : priceWords(system, value);
  const short = (value: number | null): string =>
    value === null ? NONE : shortWords(system, value);
  const rows: readonly (readonly [Message, string])[] = [
    ['opening price', price(quote.open)],
    ['highest price', price(quote.high)],
    ['lowest price', price(quote.low)],
    ['Vol', short(quote.volume)],
    ['P/E', price(quote.earningsRatio)],
    ['Mkt Cap', short(quote.marketCap)],
    ['52W H', price(quote.high52)],
    ['52W L', price(quote.low52)],
    ['Avg Vol', short(quote.averageVolume)],
    ['Yield', quote.yield === null ? NONE : percentWords(system, quote.yield, false)],
    ['Beta', price(quote.beta)],
    ['EPS', price(quote.earnings)],
  ];
  const columns = width >= 640 ? 4 : 2;
  const wide = Math.floor(width / columns);
  return (
    <Row wrap gapPx={0} align="stretch">
      {Array.from({ length: 4 }, (_, at) => (
        <Stack
          key={at}
          gapPx={5}
          style={{
            layout: { width: px(wide), padding: insets(4, 14, 4, at % columns === 0 ? 0 : 14) },
            ...(at % columns === 0
              ? {}
              : {
                  border: {
                    width: 0,
                    style: 'solid' as const,
                    color: transparentColor,
                    sides: { left: { width: 1, color: colorToken('borderSubtle') } },
                  },
                }),
          }}
        >
          {rows.slice(at * 3, at * 3 + 3).map(([name, value]) => (
            <Row key={name} justify="between" gapPx={8}>
              <Text size={12} tone="muted" style={{ typography: { truncate: true } }}>
                {t(name)}
              </Text>
              <Text size={12} weight={600} style={{ typography: { tabularNums: true } }}>
                {value}
              </Text>
            </Row>
          ))}
        </Stack>
      ))}
    </Row>
  );
}

const Block = ({ children }: { readonly children: React.ReactNode }): React.ReactElement => (
  <Box
    style={{
      layout: { padding: insets(14, 0) },
      border: {
        width: 0,
        style: 'solid',
        color: transparentColor,
        sides: { top: { width: 1, color: colorToken('borderSubtle') } },
      },
    }}
  >
    {children}
  </Box>
);

/** The symbol that is open, or the news of the market. */
export function Stage({
  session,
  width,
  height,
}: {
  readonly session: StocksSession;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const t = useTranslation();
  const { preferences } = useStocks(session);
  const { quotes, charts, unknown, trouble } = useMarket(session);
  const look = useLook(session);
  const { symbol, range, volume } = preferences;
  const wide = Math.max(240, width - 2 * PAD);
  const listing = symbol === null ? undefined : session.listing(symbol);
  const said = trouble ?? look.trouble;
  const chart = symbol === null ? undefined : charts[chartKey(symbol, range)];
  const quote = symbol === null ? undefined : quotes[symbol];
  const high = Math.max(190, Math.min(420, height - 330));
  const missing =
    symbol !== null &&
    (unknown.has(symbol)
      ? t('This source of prices does not know {symbol}.', { symbol })
      : chart && chart.candles.length === 0
        ? t('There is no data for the selected range.')
        : null);
  return (
    <ScrollView
      key={symbol ?? ''}
      ariaLabel={symbol ?? t('Business News')}
      style={{ layout: { width: px(width), height: px(height) } }}
    >
      <Stack gapPx={14} style={{ layout: { width: px(width), padding: insets(6, PAD, 24, PAD) } }}>
        {said && (
          <Text size={12.5} tone="critical">
            {phraseWords(said, t)}
          </Text>
        )}
        {symbol !== null && (
          <>
            <Head
              listing={listing ?? { symbol, name: '', exchange: '', currency: '', zone: 'UTC' }}
              quote={quote}
              simulated={!isReal(session.live.source, symbol)}
            />
            <Block>
              <Ranges range={range} onChange={(next) => session.range(next)} />
              {chart && !missing ? (
                <PriceChart
                  key={chartKey(symbol, range)}
                  chart={chart}
                  quote={quote}
                  width={wide}
                  height={high}
                  volume={volume}
                />
              ) : (
                <Box
                  style={{
                    layout: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: px(wide),
                      height: px(high + 24),
                    },
                  }}
                >
                  <Text size={13} tone="muted">
                    {missing || t('Loading')}
                  </Text>
                </Box>
              )}
            </Block>
            {quote && (
              <Block>
                <Figures quote={quote} width={wide} />
              </Block>
            )}
          </>
        )}
        {symbol === null ? (
          <News session={session} symbol={null} width={wide} />
        ) : (
          <Block>
            <News session={session} symbol={symbol} width={wide} />
          </Block>
        )}
      </Stack>
    </ScrollView>
  );
}
