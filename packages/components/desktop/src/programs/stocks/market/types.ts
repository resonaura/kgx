/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What can be looked up: a share, a fund, an index or a currency. */
export interface Listing {
  readonly symbol: string;
  readonly name: string;
  readonly exchange: string;
  readonly currency: string;
  /** Where its market opens and closes. */
  readonly zone: string;
}

export type Phase = 'pre' | 'open' | 'after' | 'closed';

/** What is known of the price now. What a source does not tell is null. */
export interface Quote extends Listing {
  readonly price: number;
  /** What it cost when the market closed the day before. */
  readonly before: number;
  readonly open: number | null;
  readonly high: number | null;
  readonly low: number | null;
  readonly volume: number | null;
  readonly averageVolume: number | null;
  readonly high52: number | null;
  readonly low52: number | null;
  readonly marketCap: number | null;
  /** Of the price to what is earned with a share. */
  readonly earningsRatio: number | null;
  readonly earnings: number | null;
  /** A part of the price: 0.01 is one percent. */
  readonly yield: number | null;
  readonly beta: number | null;
  readonly phase: Phase;
  /** The price outside the hours of the market. */
  readonly outside: number | null;
  readonly at: number;
}

export const RANGES = [
  '1D',
  '1W',
  '1M',
  '3M',
  '6M',
  'YTD',
  '1Y',
  '2Y',
  '5Y',
  '10Y',
  'ALL',
] as const;
export type Range = (typeof RANGES)[number];

export interface Candle {
  /** When it begins. */
  readonly at: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
}

export interface Chart {
  readonly symbol: string;
  readonly range: Range;
  readonly candles: readonly Candle[];
  /** What the change is counted from; for a day it is the close before it. */
  readonly base: number;
  /** For how many candles there is room: a day that goes on is not over at its last price. */
  readonly room: number;
  readonly zone: string;
}

/** What happened on the market. The words are told in the language of the person. */
export type Story =
  | {
      readonly id: string;
      readonly at: number;
      readonly kind: 'moves' | 'high' | 'low' | 'busy';
      readonly symbol: string;
      readonly name: string;
      /** The change of the price, or how many times the usual volume there was. */
      readonly value: number;
      readonly line: readonly number[];
      /** The close before this day. */
      readonly before: number;
    }
  | {
      readonly id: string;
      readonly at: number;
      readonly kind: 'market';
      readonly up: number;
      readonly down: number;
      readonly best: Mover;
      readonly worst: Mover;
      readonly line: readonly number[];
      /** The close before this day. */
      readonly before: number;
    }
  | {
      readonly id: string;
      readonly at: number;
      readonly kind: 'article';
      readonly title: string;
      readonly publisher: string;
      readonly url: string;
      readonly symbol?: string;
    };
export interface Mover {
  readonly symbol: string;
  readonly value: number;
}

export interface Pace {
  readonly quotes: number;
  readonly chart: number;
}

/** Where the prices come from. */
export interface MarketData {
  /** The prices are made up, and the person is told so. */
  readonly simulated: boolean;
  /** Those of a source of made up prices that are real all the same. */
  readonly real?: (symbol: string) => boolean;
  /** How long a price is good before it is asked for again. */
  readonly every: Pace;
  readonly everyOf?: (symbol: string) => Pace;
  readonly find: (query: string, signal: AbortSignal) => Promise<readonly Listing[]>;
  readonly quote: (symbol: string, signal: AbortSignal) => Promise<Quote | null>;
  readonly chart: (symbol: string, range: Range, signal: AbortSignal) => Promise<Chart>;
  /** What is told of these symbols; there may be nobody who tells. */
  readonly stories?: (symbols: readonly string[], signal: AbortSignal) => Promise<readonly Story[]>;
}
