/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { phrase, type Said } from '../../locale/phrase.js';
import { MarketError } from './market/twelve.js';
import type { Chart, MarketData, Quote, Range, Story } from './market/types.js';

export interface MarketLook {
  readonly quotes: Readonly<Record<string, Quote>>;
  /** Those that the source does not know. */
  readonly unknown: ReadonlySet<string>;
  /** Under the symbol and the range. */
  readonly charts: Readonly<Record<string, Chart>>;
  readonly stories: Readonly<Record<string, readonly Story[]>>;
  readonly trouble: Said | null;
}
export const chartKey = (symbol: string, range: Range): string => `${symbol} ${range}`;
const NEWS = '';

/** What is looked at: only that is asked for. */
export interface Wanted {
  readonly symbols: readonly string[];
  /** The one that is open, and its range. */
  readonly open?: { readonly symbol: string; readonly range: Range };
  /** Of whom stories are told: of one symbol, or of all of the market. */
  readonly stories?: string | null;
}

const EMPTY: MarketLook = {
  quotes: {},
  unknown: new Set(),
  charts: {},
  stories: {},
  trouble: null,
};
/** A closed market changes nothing, so it is asked seldom. */
const RESTS = 12;
const LOOKS = 1000;
const FAILED = 30_000;

export function troubleOf(error: unknown): Said {
  if (!(error instanceof MarketError))
    return phrase('The prices could not be loaded: {reason}', {
      reason: error instanceof Error ? error.message : String(error),
    });
  if (error.refusal === 'key') return 'The key is not accepted. Check it in the settings.';
  if (error.refusal === 'limit')
    return 'No more prices can be asked for today or this minute with this key.';
  if (error.refusal === 'plan') return 'Your plan does not include some of these symbols.';
  return phrase('The prices could not be loaded: {reason}', { reason: error.message });
}

/** Keeps the prices that somebody looks at fresh. */
export class Live {
  readonly state = createValue<MarketLook>(EMPTY);
  private readonly watchers = new Set<() => Wanted>();
  private readonly asked = new Map<string, number>();
  private abort = new AbortController();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private data: MarketData,
    private readonly now: () => number = Date.now,
  ) {}

  get source(): MarketData {
    return this.data;
  }
  use(data: MarketData): void {
    this.abort.abort();
    this.abort = new AbortController();
    this.data = data;
    this.asked.clear();
    this.state.set(() => EMPTY);
    this.look();
  }

  /** Asks for what somebody wants, until they look away. */
  watch(wanted: () => Wanted): () => void {
    this.watchers.add(wanted);
    this.timer ??= setInterval(() => this.look(), LOOKS);
    this.look();
    return () => {
      this.watchers.delete(wanted);
      if (this.watchers.size > 0) return;
      clearInterval(this.timer);
      this.timer = undefined;
    };
  }
  refresh(): void {
    this.asked.clear();
    this.state.set((state) => ({ ...state, trouble: null }));
    this.look();
  }

  look(): void {
    for (const wanted of this.watchers) {
      const { symbols, open, stories } = wanted();
      if (open) this.see(open.symbol, open.range);
      for (const symbol of symbols) this.see(symbol, '1D');
      if (stories !== undefined) this.hear(stories, symbols);
    }
  }

  private see(symbol: string, range: Range): void {
    const { quotes, unknown } = this.state.state();
    if (unknown.has(symbol)) return;
    const every = this.data.everyOf?.(symbol) ?? this.data.every;
    const rests = quotes[symbol]?.phase === 'closed' ? RESTS : 1;
    this.ask(`quote ${symbol}`, every.quotes * rests, async (signal) => {
      const quote = await this.data.quote(symbol, signal);
      if (signal.aborted) return;
      this.state.set((state) =>
        quote
          ? { ...state, trouble: null, quotes: { ...state.quotes, [symbol]: quote } }
          : { ...state, unknown: new Set([...state.unknown, symbol]) },
      );
    });
    const key = chartKey(symbol, range);
    const long = range === '1D' ? 1 : 4;
    this.ask(`chart ${key}`, every.chart * rests * long, async (signal) => {
      const chart = await this.data.chart(symbol, range, signal);
      if (!signal.aborted)
        this.state.set((state) => ({ ...state, charts: { ...state.charts, [key]: chart } }));
    });
  }

  private hear(of: string | null, symbols: readonly string[]): void {
    const { stories } = this.data;
    if (!stories) return;
    const key = of ?? NEWS;
    this.ask(`stories ${key}`, this.data.every.chart * 6, async (signal) => {
      const told = await stories(of === null ? symbols : [of], signal);
      if (!signal.aborted)
        this.state.set((state) => ({ ...state, stories: { ...state.stories, [key]: told } }));
    });
  }

  private ask(key: string, every: number, how: (signal: AbortSignal) => Promise<void>): void {
    const { signal } = this.abort;
    const now = this.now();
    if ((this.asked.get(key) ?? -Infinity) > now - every) return;
    // Until it answers nobody asks the same again.
    this.asked.set(key, Infinity);
    void how(signal).then(
      () => {
        if (!signal.aborted) this.asked.set(key, this.now());
      },
      (error: unknown) => {
        if (signal.aborted) return;
        this.asked.set(key, this.now() - every + Math.min(every, FAILED));
        this.state.set((state) => ({ ...state, trouble: troubleOf(error) }));
      },
    );
  }
}
