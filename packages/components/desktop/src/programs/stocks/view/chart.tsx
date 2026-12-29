/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, px } from '@kgx/ir';
import { Box, Row, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { TimeLocale } from '../../../locale/state.js';
import { HOUR, wallAt } from '../../calendar/time/zone.js';
import { useCss } from '../../photos/edit/graph.js';
import { Drawing } from '../../voice/view/drawing.js';
import {
  formatMoment,
  formatSystemDate,
  formatSystemTime,
  useSystemTimeLocale,
} from '../../../locale/system.js';
import type { Chart, Quote, Range } from '../market/types.js';
import { frameOf, marksOf, paintChart, RIGHT, stepsOf } from './draw.js';
import { percentWords, priceWords, shortWords, signedWords, wayOf } from './parts.js';

/** Times are those of the market, as it opens and closes there. */
const inZone = (system: TimeLocale, zone: string): TimeLocale => ({ ...system, timeZone: zone });
const DAYS: ReadonlySet<Range> = new Set(['3M', '6M', 'YTD', '1Y', '2Y', '5Y', '10Y', 'ALL']);

export function momentWords(system: TimeLocale, at: number, range: Range, zone: string): string {
  const there = inZone(system, zone);
  const date = new Date(at);
  const day = (options: Intl.DateTimeFormatOptions): string =>
    formatSystemDate(there, date, options);
  const time = formatSystemTime(there, date, {});
  if (range === '1D') return time;
  if (DAYS.has(range))
    return day({ day: 'numeric', month: 'short', year: 'numeric', weekday: 'short' });
  return `${day({ weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
}

function markWords(
  system: TimeLocale,
  range: Range,
  zone: string,
): readonly [part: (at: number) => string, words: (at: number) => string] {
  const there = inZone(system, zone);
  const as =
    (options: Intl.DateTimeFormatOptions) =>
    (at: number): string =>
      formatSystemDate(there, new Date(at), options);
  const day = as({ day: 'numeric', month: 'numeric', year: 'numeric' });
  if (range === '1D')
    return [
      (at) => String(Math.floor(wallAt(at, zone) / HOUR)),
      (at) =>
        formatMoment(there, at, {
          hour: 'numeric',
          ...(system.is24HourTime ? { minute: '2-digit' } : {}),
        }),
    ];
  if (range === '1W') return [day, as({ weekday: 'short', day: 'numeric' })];
  if (range === '1M') return [day, as({ day: 'numeric', month: 'short' })];
  if (DAYS.has(range) && range !== '2Y' && range !== '5Y' && range !== '10Y' && range !== 'ALL')
    return [as({ month: 'numeric', year: 'numeric' }), as({ month: 'short' })];
  if (range === '2Y')
    return [as({ month: 'numeric', year: 'numeric' }), as({ month: 'short', year: '2-digit' })];
  return [as({ year: 'numeric' }), as({ year: 'numeric' })];
}

export function PriceChart({
  chart,
  quote,
  width,
  height,
  volume,
}: {
  readonly chart: Chart;
  readonly quote: Quote | undefined;
  readonly width: number;
  readonly height: number;
  readonly volume: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const css = useCss();
  const { candles, base, range, zone } = chart;
  const [held, setHeld] = React.useState<number | null>(null);
  const frame = frameOf(chart, width, height, volume);
  const marks = React.useMemo(
    () => marksOf(chart, ...markWords(system, range, zone), Math.floor((width - RIGHT) / 74)),
    [chart, system, range, zone, width],
  );
  // All of them in one way: there is no room for eight digits.
  const long = frame.high >= 10_000;
  const prices = stepsOf(frame.low, frame.high, Math.max(2, Math.floor(height / 62))).map(
    (price) => ({
      price,
      words: long ? shortWords(system, price) : priceWords(system, price, chart.symbol),
    }),
  );
  const at = held === null ? null : Math.min(held, candles.length - 1);
  const one = at === null ? undefined : candles[at];
  const last = one ?? candles.at(-1);
  const change = last ? last.close - base : 0;
  const words = last
    ? `${momentWords(system, last.at, range, zone)}, ${priceWords(system, last.close, chart.symbol)}, ${percentWords(system, change / base)}`
    : '';
  const go = (by: number): void =>
    setHeld(Math.max(0, Math.min(candles.length - 1, (at ?? candles.length - 1) + by)));
  const facts = (text: string, color?: 'hueRed' | 'hueGreen') => (
    <Text
      size={12}
      weight={600}
      tone={color ? 'primary' : 'muted'}
      style={{
        typography: { tabularNums: true, ...(color ? { color: colorToken(color) } : {}) },
      }}
    >
      {text}
    </Text>
  );

  return (
    <Box style={{ layout: { width: px(width) } }}>
      <Row gapPx={10} align="center" style={{ layout: { height: px(24), padding: insets(0, 2) } }}>
        {one ? (
          <>
            {facts(momentWords(system, one.at, range, zone))}
            <Text size={13} weight={700} style={{ typography: { tabularNums: true } }}>
              {priceWords(system, one.close, chart.symbol)}
            </Text>
            {facts(
              `${signedWords(system, change, last?.close, chart.symbol)} (${percentWords(system, change / base)})`,
              wayOf(change) === 'hueRed' ? 'hueRed' : 'hueGreen',
            )}
            {volume && one.volume > 0 && facts(`${t('Vol')} ${shortWords(system, one.volume)}`)}
          </>
        ) : (
          range !== '1D' &&
          quote &&
          facts(
            `${signedWords(system, quote.price - base, quote.price, chart.symbol)} (${percentWords(system, quote.price / base - 1)})`,
            wayOf(quote.price - base) === 'hueRed' ? 'hueRed' : 'hueGreen',
          )
        )}
      </Row>
      <Drawing
        width={width}
        height={height}
        label={t('Price chart')}
        moves={false}
        value={at ?? candles.length - 1}
        most={Math.max(1, candles.length - 1)}
        words={words}
        draw={(ctx) => paintChart(ctx, { chart, frame, marks, prices, volume, css, held: at })}
        onHold={(x) => setHeld(frame.at(x))}
        onPull={(x) => setHeld(frame.at(x))}
        onLetGo={() => setHeld(null)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') go(-1);
          else if (event.key === 'ArrowRight') go(1);
          else if (event.key === 'Escape' && held !== null) setHeld(null);
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
      />
    </Box>
  );
}
