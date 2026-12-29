/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  SolidMaterial,
  type ColorValue,
  type SemanticColorToken,
} from '@kgx/ir';
import { Box, Canvas, Pressable, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { formatSystemNumber, useSystemTimeLocale } from '../../../locale/system.js';
import type { TimeLocale } from '../../../locale/state.js';
import { useCss, type Drawing } from '../../photos/edit/graph.js';
import type { MarketLook } from '../live.js';
import type { Pill, StocksLibrary } from '../library/types.js';
import { isPair } from '../market/rates.js';
import type { Chart, Quote } from '../market/types.js';
import type { StocksLook, StocksSession } from '../session.js';

export const useLook = ({ view }: StocksSession): StocksLook =>
  React.useSyncExternalStore(view.subscribe, view.state, view.state);
export const useStocks = ({ store }: StocksSession): StocksLibrary =>
  React.useSyncExternalStore(store.subscribe, store.state, store.state);
export const useMarket = ({ live }: StocksSession): MarketLook =>
  React.useSyncExternalStore(live.state.subscribe, live.state.state, live.state.state);

export const NONE = '—';
export const wayOf = (change: number): SemanticColorToken => (change < 0 ? 'hueRed' : 'hueGreen');

/** Prices of less than a unit, and those of currencies, which move by little, have four digits. */
const digitsOf = (symbol: string, price: number): number =>
  Math.abs(price) < (isPair(symbol) ? 20 : 1) ? 4 : 2;

export const priceWords = (system: TimeLocale, price: number, symbol = ''): string => {
  const digits = digitsOf(symbol, price);
  return formatSystemNumber(system, price, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
};
/** A change, with as many digits as the price that changed. */
export const signedWords = (
  system: TimeLocale,
  change: number,
  price = Infinity,
  symbol = '',
): string => {
  const digits = digitsOf(symbol, price);
  return formatSystemNumber(system, change, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: 'exceptZero',
  });
};
export const percentWords = (system: TimeLocale, part: number, signed = true): string =>
  formatSystemNumber(system, part, {
    style: 'percent',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: signed ? 'exceptZero' : 'auto',
  });
export const shortWords = (system: TimeLocale, value: number): string =>
  formatSystemNumber(system, value, { notation: 'compact', maximumSignificantDigits: 4 });

export function pillWords(system: TimeLocale, quote: Quote, pill: Pill): string {
  if (pill === 'cap') return quote.marketCap === null ? NONE : shortWords(system, quote.marketCap);
  return pill === 'price'
    ? signedWords(system, quote.price - quote.before, quote.price, quote.symbol)
    : percentWords(system, quote.price / quote.before - 1);
}

/** A small line of the day. */
export const Spark = React.memo(function Spark({
  chart,
  width,
  height,
}: {
  readonly chart: Chart | undefined;
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const line = React.useMemo(() => chart?.candles.map(({ close }) => close) ?? [], [chart]);
  return (
    <Line
      line={line}
      base={chart?.base}
      room={chart?.room ?? 0}
      width={width}
      height={height}
      label=""
    />
  );
});

/** A line in the colour of its way, over what it is counted from. */
export function Line({
  line,
  base = line[0],
  room = line.length,
  width,
  height,
  label,
  fill = true,
  ink,
}: {
  readonly line: readonly number[];
  readonly base?: number | undefined;
  readonly room?: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly fill?: boolean;
  /** For where all is of one colour. */
  readonly ink?: ColorValue;
}): React.ReactElement {
  const css = useCss();
  const draw: Drawing = (ctx) => {
    ctx.clearRect(0, 0, width, height);
    const last = line.at(-1);
    if (last === undefined || base === undefined) return;
    const low = Math.min(base, ...line);
    const high = Math.max(base, ...line);
    const spread = high - low || 1;
    const x = (at: number): number => (at / Math.max(1, room - 1)) * width;
    const y = (value: number): number => height - 3 - ((value - low) / spread) * (height - 6);
    const color = (alpha?: number): ColorValue => ink ?? colorToken(wayOf(last - base), alpha);
    ctx.lineWidth = 1;
    ctx.strokeStyle = css(colorToken('textPrimary', 0.28));
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(0, y(base));
    ctx.lineTo(width, y(base));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    line.forEach((value, at) =>
      at === 0 ? ctx.moveTo(x(0), y(value)) : ctx.lineTo(x(at), y(value)),
    );
    ctx.strokeStyle = css(color());
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (!fill || ink) return;
    ctx.lineTo(x(line.length - 1), height);
    ctx.lineTo(0, height);
    ctx.closePath();
    const shade = ctx.createLinearGradient(0, 0, 0, height);
    shade.addColorStop(0, css(color(0.28)));
    shade.addColorStop(1, css(color(0)));
    ctx.fillStyle = shade;
    ctx.fill();
  };
  return (
    <Canvas
      width={width}
      height={height}
      onDraw={(ctx) => draw(ctx, css)}
      aria-label={label}
      style={{
        layout: { width: px(width), height: px(height), flexShrink: 0 },
        pointerEvents: 'none',
      }}
    />
  );
}

/** The coloured field of a row; a press shows another figure in all of them. */
export function PillField({
  session,
  quote,
  pill,
}: {
  readonly session: StocksSession;
  readonly quote: Quote | undefined;
  readonly pill: Pill;
}): React.ReactElement {
  const t = useTranslation();
  const words = usePillWords(quote, pill);
  return (
    <Pressable
      ariaLabel={`${words}. ${t('Toggle price change display')}`}
      title={t('Toggle price change display')}
      onActivate={() => session.turnPill()}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'end',
          minWidth: px(58),
          height: px(18),
          padding: insets(0, 5),
        },
        corners: corners(5, 'superellipse', 1.4),
        material: new SolidMaterial(
          quote ? colorToken(wayOf(quote.price - quote.before)) : colorToken('controlFill'),
        ),
        states: { hover: { opacity: 0.86 } },
      }}
    >
      <Text
        size={11.5}
        weight={600}
        style={{
          typography: {
            tabularNums: true,
            color: quote ? colorToken('accentForeground') : colorToken('textMuted'),
          },
        }}
      >
        {words}
      </Text>
    </Pressable>
  );
}
function usePillWords(quote: Quote | undefined, pill: Pill): string {
  const system = useSystemTimeLocale();
  return quote ? pillWords(system, quote, pill) : NONE;
}
export const Rule = (): React.ReactElement => (
  <Box
    style={{
      layout: { height: px(1), flexShrink: 0, alignSelf: 'stretch' },
      material: new SolidMaterial(colorToken('borderSubtle')),
    }}
  />
);
