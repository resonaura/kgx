/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '@kgx/desktop';
import type { Rates } from './host.js';

const ADDRESS = 'https://open.er-api.com/v6/latest/USD';
const DAY = 86_400_000;

const fields = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};

function readRates(value: unknown, at: number): Rates | null {
  const of = Object.fromEntries(
    Object.entries(fields(fields(value).rates)).flatMap(([code, rate]) =>
      typeof rate === 'number' && rate > 0 && Number.isFinite(rate) ? [[code, rate]] : [],
    ),
  );
  return Object.keys(of).length > 0 ? { at, of, source: 'exchangerate-api.com' } : null;
}

export interface RatesOptions {
  readonly store: StorePort;
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => number;
}

/** Rates of today, kept so that they are asked for once a day and are there without a network. */
export function openRates({
  store,
  fetch: ask = globalThis.fetch.bind(globalThis),
  now = Date.now,
}: RatesOptions): (signal: AbortSignal) => Promise<Rates> {
  let kept: Rates | null | undefined;
  let coming: Promise<Rates> | undefined;
  const load = (): Rates | null => {
    try {
      const value = fields(JSON.parse(store.load() ?? 'null'));
      return typeof value.at === 'number' ? readRates({ rates: value.of }, value.at) : null;
    } catch {
      // They are fetched anew.
      return null;
    }
  };
  const get = async (): Promise<Rates> => {
    // Nothing of the person or of the query is in it: all rates are asked for at once.
    const answer = await ask(ADDRESS, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!answer.ok) throw new Error(`The rates do not come: ${answer.status}`);
    const made = readRates(await answer.json(), now());
    if (!made) throw new Error('The rates cannot be read.');
    kept = made;
    store.save(JSON.stringify(made));
    return made;
  };
  return async () => {
    kept ??= load();
    if (kept && now() - kept.at < DAY) return kept;
    coming ??= get().finally(() => {
      coming = undefined;
    });
    // Old rates are better than none, and say how old they are.
    return kept
      ? coming.catch(() => kept ?? Promise.reject(new Error('There are no rates.')))
      : coming;
  };
}
