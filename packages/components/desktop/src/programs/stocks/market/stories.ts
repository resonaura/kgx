/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { sampleOf } from './listings.js';
import { simulatedChart, simulatedQuote } from './simulate.js';
import type { Quote, Story } from './types.js';

const changeOf = ({ price, before }: Quote): number => price / before - 1;

/** What there is to tell of the made up market: only what its own prices did. */
export function tellStories(symbols: readonly string[], now: number): readonly Story[] {
  const known = symbols.flatMap((symbol) => {
    const sample = sampleOf(symbol);
    return sample ? [{ sample, quote: simulatedQuote(sample, now) }] : [];
  });
  const line = (at: (typeof known)[number]): readonly number[] =>
    simulatedChart(at.sample, '1D', now).candles.map(({ close }) => close);
  const own: Story[] = known.flatMap((one): readonly Story[] => {
    const { quote } = one;
    const { symbol, name, price, high52, low52, volume, averageVolume, at } = quote;
    const change = changeOf(quote);
    const base = { symbol, name, at, line: line(one), before: quote.before };
    const told: Story[] = [];
    if (Math.abs(change) >= 0.004)
      told.push({ ...base, id: `${symbol}-moves`, kind: 'moves', value: change });
    if (high52 !== null && price >= high52 * 0.985)
      told.push({ ...base, id: `${symbol}-high`, kind: 'high', value: price / high52 - 1 });
    if (low52 !== null && price <= low52 * 1.015)
      told.push({ ...base, id: `${symbol}-low`, kind: 'low', value: price / low52 - 1 });
    if (volume !== null && averageVolume !== null && volume > averageVolume * 1.12)
      told.push({ ...base, id: `${symbol}-busy`, kind: 'busy', value: volume / averageVolume });
    return told;
  });
  const sorted = own.toSorted(
    (one, other) =>
      Number(other.kind === 'moves' && Math.abs(other.value)) -
      Number(one.kind === 'moves' && Math.abs(one.value)),
  );
  if (known.length < 3) return sorted;
  const ranked = known.toSorted((one, other) => changeOf(other.quote) - changeOf(one.quote));
  const [best, worst] = [ranked[0], ranked.at(-1)];
  if (!best || !worst) return sorted;
  const index = known.find(({ sample }) => sample.symbol.startsWith('^')) ?? best;
  return [
    {
      id: 'market',
      kind: 'market',
      at: Math.max(...known.map(({ quote }) => quote.at)),
      up: known.filter(({ quote }) => changeOf(quote) > 0).length,
      down: known.filter(({ quote }) => changeOf(quote) < 0).length,
      best: { symbol: best.quote.symbol, value: changeOf(best.quote) },
      worst: { symbol: worst.quote.symbol, value: changeOf(worst.quote) },
      line: line(index),
      before: index.quote.before,
    },
    ...sorted,
  ];
}
