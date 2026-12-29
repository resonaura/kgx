/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, pct, px, rgba, type ColorValue } from '@kgx/ir';
import { Box, Row, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import type { Value } from '../../core/value.js';
import { linkToStock } from '../../programs/stocks/links.js';
import { chartKey, type Live } from '../../programs/stocks/live.js';
import { firstStocks } from '../../programs/stocks/library/store.js';
import type { StocksLibrary } from '../../programs/stocks/library/types.js';
import { sampleOf } from '../../programs/stocks/market/listings.js';
import { isReal } from '../../programs/stocks/market/open.js';
import { simulatedChart, simulatedQuote } from '../../programs/stocks/market/simulate.js';
import type { Chart, Quote } from '../../programs/stocks/market/types.js';
import {
  Line,
  NONE,
  percentWords,
  priceWords,
  signedWords,
  wayOf,
} from '../../programs/stocks/view/parts.js';
import type { WidgetConfig, WidgetProvider, WidgetRenderContext } from '../sdk/types.js';
import { WidgetLink } from '../view/controls.js';

export const STOCKS_WIDGET = 'com.kazumigx.yuzuos.stocks.watchlist';
/** Shows the open list instead of one symbol. */
const LIST = 'list';

/** What the widget reads: the lists of the person, and the prices of what is seen. */
export interface StocksSource {
  readonly live: Live;
  readonly store: Pick<Value<StocksLibrary>, 'state' | 'subscribe'>;
  /** Reads both again: another program changed them. */
  readonly again?: () => void;
}

interface Shown {
  readonly symbol: string;
  readonly name: string;
  readonly quote: Quote | undefined;
  readonly chart: Chart | undefined;
}

const symbolsOf = ({ lists, preferences }: StocksLibrary): readonly string[] =>
  (lists.find(({ id }) => id === preferences.list) ?? lists[0])?.symbols ?? [];

type Context = WidgetRenderContext<null>;
const wantedOf = (context: Context, library: StocksLibrary): readonly string[] => {
  const { symbol = LIST } = context.config;
  const count = context.family === 'large' ? 6 : context.family === 'medium' ? 3 : 1;
  return typeof symbol === 'string' && symbol !== LIST
    ? [symbol]
    : symbolsOf(library).slice(0, count);
};

/** The colours of the widget: those of the prices, or one ink where all is of one colour. */
function useInk(context: Context): {
  readonly plain: ColorValue;
  readonly way: (change: number) => ColorValue;
} {
  const plain = context.dark ? rgba(255, 255, 255) : rgba(0, 0, 0);
  const mono = context.renderingMode === 'monochrome';
  return { plain, way: (change) => (mono ? plain : colorToken(wayOf(change))) };
}

function One({
  context,
  shown,
}: {
  readonly context: Context;
  readonly shown: Shown;
}): React.ReactElement {
  const system = useSystemTimeLocale();
  const { plain, way } = useInk(context);
  const { symbol, name, quote, chart } = shown;
  const small = context.family === 'small';
  const [wide, high] = small ? [142, 52] : [328, context.family === 'large' ? 224 : 66];
  const change = quote ? quote.price - quote.before : 0;
  const words = quote
    ? `${signedWords(system, change, quote.price, symbol)}  ${percentWords(system, change / quote.before)}`
    : NONE;
  return (
    <WidgetLink
      context={context}
      uri={linkToStock(symbol)}
      label={`${symbol}, ${quote ? priceWords(system, quote.price, symbol) : NONE}, ${words}`}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          justifyContent: 'between',
          width: pct(100),
          height: pct(100),
        },
      }}
    >
      <Row justify="between" align="start" gapPx={8} style={{ layout: { width: pct(100) } }}>
        <Stack gapPx={1} style={{ layout: { flexGrow: 1, width: px(0) } }}>
          <Text size={14} weight={700} style={{ typography: { color: plain } }}>
            {symbol}
          </Text>
          <Text
            size={11}
            style={{ typography: { color: plain, truncate: true, align: 'left' }, opacity: 0.6 }}
          >
            {name}
          </Text>
        </Stack>
        {!small && <Price quote={quote} words={words} plain={plain} color={way(change)} />}
      </Row>
      <Line
        line={chart?.candles.map(({ close }) => close) ?? []}
        base={chart?.base}
        room={chart?.room ?? 0}
        width={wide}
        height={high}
        label=""
        {...(context.renderingMode === 'monochrome' ? { ink: plain } : {})}
      />
      {small && <Price quote={quote} words={words} plain={plain} color={way(change)} left />}
    </WidgetLink>
  );
}

function Price({
  quote,
  words,
  plain,
  color,
  left = false,
}: {
  readonly quote: Quote | undefined;
  readonly words: string;
  readonly plain: ColorValue;
  readonly color: ColorValue;
  readonly left?: boolean;
}): React.ReactElement {
  const system = useSystemTimeLocale();
  return (
    <Stack gapPx={0} style={{ layout: { alignItems: left ? 'start' : 'end' } }}>
      <Text size={17} weight={700} style={{ typography: { color: plain, tabularNums: true } }}>
        {quote ? priceWords(system, quote.price, quote.symbol) : NONE}
      </Text>
      <Text size={11} weight={600} style={{ typography: { color, tabularNums: true } }}>
        {words}
      </Text>
    </Stack>
  );
}

function ListRow({
  context,
  shown,
  height,
}: {
  readonly context: Context;
  readonly shown: Shown;
  readonly height: number;
}): React.ReactElement {
  const system = useSystemTimeLocale();
  const { plain, way } = useInk(context);
  const { symbol, name, quote, chart } = shown;
  const change = quote ? quote.price - quote.before : 0;
  const percent = quote ? percentWords(system, change / quote.before) : NONE;
  return (
    <WidgetLink
      context={context}
      uri={linkToStock(symbol)}
      label={`${symbol}, ${quote ? priceWords(system, quote.price, symbol) : NONE}, ${percent}`}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(10),
          width: pct(100),
          height: px(height),
        },
      }}
    >
      <Stack gapPx={0} style={{ layout: { flexGrow: 1, width: px(0) } }}>
        <Text size={13} weight={700} style={{ typography: { color: plain, align: 'left' } }}>
          {symbol}
        </Text>
        <Text
          size={10.5}
          style={{ typography: { color: plain, truncate: true, align: 'left' }, opacity: 0.6 }}
        >
          {name}
        </Text>
      </Stack>
      <Line
        line={chart?.candles.map(({ close }) => close) ?? []}
        base={chart?.base}
        room={chart?.room ?? 0}
        width={74}
        height={Math.min(34, height - 8)}
        label=""
        {...(context.renderingMode === 'monochrome' ? { ink: plain } : {})}
      />
      <Stack gapPx={0} style={{ layout: { alignItems: 'end', minWidth: px(76) } }}>
        <Text size={13} weight={600} style={{ typography: { color: plain, tabularNums: true } }}>
          {quote ? priceWords(system, quote.price, symbol) : NONE}
        </Text>
        <Text
          size={11}
          weight={600}
          style={{ typography: { color: way(change), tabularNums: true } }}
        >
          {percent}
        </Text>
      </Stack>
    </WidgetLink>
  );
}

function Whole({
  context,
  shown,
  simulated,
}: {
  readonly context: Context;
  readonly shown: readonly Shown[];
  readonly simulated: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const { plain } = useInk(context);
  const [first] = shown;
  if (!first)
    return (
      <Box>
        <Text size={13} style={{ typography: { color: plain }, opacity: 0.6 }}>
          {t('No Symbols')}
        </Text>
      </Box>
    );
  if (context.family === 'small' || shown.length === 1)
    return <One context={context} shown={first} />;
  const large = context.family === 'large';
  return (
    <Stack gapPx={0} justify="between" style={{ layout: { width: pct(100), height: pct(100) } }}>
      {shown.map((one) => (
        <ListRow key={one.symbol} context={context} shown={one} height={large ? 50 : 48} />
      ))}
      {large && simulated && (
        <Text size={10} style={{ typography: { color: plain, align: 'left' }, opacity: 0.5 }}>
          {t('Simulated prices')}
        </Text>
      )}
    </Stack>
  );
}

/** For the gallery, and for where there is no session: the sample market as it is now. */
function Sample({ context }: { readonly context: Context }): React.ReactElement {
  const shown = wantedOf(context, firstStocks()).flatMap((symbol) => {
    const sample = sampleOf(symbol);
    return sample
      ? [
          {
            symbol,
            name: sample.name,
            quote: simulatedQuote(sample, context.now),
            chart: simulatedChart(sample, '1D', context.now),
          },
        ]
      : [];
  });
  return <Whole context={context} shown={shown} simulated />;
}

function Lively({
  context,
  source,
}: {
  readonly context: Context;
  readonly source: StocksSource;
}): React.ReactElement {
  const { live, store } = source;
  const library = React.useSyncExternalStore(store.subscribe, store.state, store.state);
  const { subscribe, state } = live.state;
  const { quotes, charts } = React.useSyncExternalStore(subscribe, state, state);
  const symbols = wantedOf(context, library);
  const wanted = React.useRef(symbols);
  wanted.current = symbols;
  React.useEffect(() => live.watch(() => ({ symbols: wanted.current })), [live]);
  const shown = symbols.map((symbol) => ({
    symbol,
    name: library.listings[symbol]?.name ?? quotes[symbol]?.name ?? '',
    quote: quotes[symbol],
    chart: charts[chartKey(symbol, '1D')],
  }));
  return (
    <Whole
      context={context}
      shown={shown}
      simulated={symbols.some((symbol) => !isReal(live.source, symbol))}
    />
  );
}

function StocksWidget({
  context,
  source,
}: {
  readonly context: Context;
  readonly source: StocksSource | undefined;
}): React.ReactElement {
  return source && context.surface !== 'gallery' ? (
    <Lively context={context} source={source} />
  ) : (
    <Sample context={context} />
  );
}

/** The prices of one symbol, or of the first ones of the open list. */
export const createStocksWidgetProvider = (
  source?: StocksSource,
): WidgetProvider<null, WidgetConfig> => ({
  manifest: {
    id: STOCKS_WIDGET,
    appId: 'stocks',
    appName: 'Stocks',
    displayName: 'Watchlist',
    description: 'Prices of the symbols that you follow, throughout the day.',
    supportedFamilies: ['small', 'medium', 'large'],
    refreshPolicy: { intervalSeconds: 0, throttleWhenHidden: true },
    configurationSchema: {
      fields: [
        {
          key: 'symbol',
          label: 'Symbol',
          type: 'dynamicOptions',
          defaultValue: LIST,
          queryKey: 'symbols',
          emptyLabel: 'Watchlist',
        },
      ],
    },
  },
  placeholder: () => null,
  getTimeline: ({ now }) => {
    source?.again?.();
    return { entries: [{ date: now, data: null }], policy: 'never' };
  },
  loadOptions: (queryKey) => {
    if (queryKey !== 'symbols') return [];
    const { listings, lists } = source?.store.state() ?? firstStocks();
    const symbols = new Set(lists.flatMap((list) => list.symbols));
    return [
      { value: LIST, label: 'Watchlist' },
      ...[...symbols].map((symbol) => ({
        value: symbol,
        label: symbol,
        ...(listings[symbol] ? { detail: listings[symbol].name } : {}),
      })),
    ];
  },
  render: (context) => <StocksWidget context={context} source={source} />,
});
