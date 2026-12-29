/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import type { StorePort } from '../../core/ports.js';
import { keepText, type Kept } from '../keep/kept.js';
import type { Token, Tokens } from './model/expression.js';
import { isAfter, isBetween, isFunction } from './model/functions.js';
import { PLACES } from './model/numbers.js';
import { KINDS, pairOf, unitsOf, type Exchange } from './model/units.js';
import type { Said } from '../../locale/phrase.js';

export const MODES = ['basic', 'scientific', 'programmer', 'formulas'] as const;
export type Mode = (typeof MODES)[number];

/** One line that was counted. */
export interface PastSum {
  readonly id: number;
  /** When it was counted. */
  readonly at: number;
  readonly tokens: Tokens;
  readonly value: number;
}

/** What stays from one day to the next. */
export interface CalculatorKept {
  readonly mode: Mode;
  /** Numbers one above the other, in place of a line with brackets. */
  readonly stacked: boolean;
  readonly converting: boolean;
  readonly history: boolean;
  readonly rad: boolean;
  readonly places: number;
  readonly commas: boolean;
  /** The bits under a whole number. */
  readonly bits: boolean;
  /** Letters only of the first 128, and not of all writing. */
  readonly plain: boolean;
  readonly memory: number | null;
  readonly exchange: Exchange;
  readonly past: readonly PastSum[];
  readonly formulas: readonly FormulaLine[];
  /** The numbers of the letters that have none in the formulas. */
  readonly sliders: Readonly<Record<string, number>>;
}

/** A line of the person; its curve may be out of sight. */
export interface FormulaLine {
  readonly id: number;
  readonly text: string;
  readonly hidden: boolean;
}

export const FIRST_KEPT: CalculatorKept = {
  mode: 'basic',
  stacked: false,
  converting: false,
  history: false,
  rad: false,
  places: 8,
  commas: true,
  bits: true,
  plain: true,
  memory: null,
  exchange: pairOf('Length'),
  past: [],
  formulas: [{ id: 1, text: '', hidden: false }],
  sliders: {},
};

export const MOST_PAST = 200;

const fields = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const real = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function readToken(value: unknown): Token | null {
  const { kind, text, value: number, name } = fields(value);
  const word = typeof name === 'string' ? name : undefined;
  switch (kind) {
    case 'typed':
      return typeof text === 'string' && /^\d*\.?\d*(e-?\d*)?$/.test(text) ? { kind, text } : null;
    case 'value':
      return real(number)
        ? { kind, value: number, ...(word === undefined ? {} : { name: word }) }
        : null;
    case 'between':
      return word !== undefined && isBetween(word) ? { kind, name: word } : null;
    case 'after':
      return word !== undefined && isAfter(word) ? { kind, name: word } : null;
    case 'open':
      if (word === undefined) return { kind };
      return isFunction(word) ? { kind, name: word } : null;
    case 'close':
    case 'minus':
      return { kind };
    default:
      return null;
  }
}

function readPast(value: unknown): PastSum | null {
  const { id, at, tokens, value: number } = fields(value);
  if (!real(id) || !real(at) || !real(number) || !Array.isArray(tokens)) return null;
  const read = tokens.map(readToken);
  const known = read.filter((token) => token !== null);
  return known.length === read.length && known.length > 0
    ? { id, at, tokens: known, value: number }
    : null;
}

function readFormulas(value: unknown): readonly FormulaLine[] {
  const texts = (Array.isArray(value) ? value : []).slice(0, MOST_PAST).flatMap((line) => {
    const { text, hidden } = fields(line);
    return typeof text === 'string' ? [{ text, hidden: hidden === true }] : [];
  });
  return texts.length === 0
    ? FIRST_KEPT.formulas
    : texts.map((line, index) => ({ ...line, id: index + 1 }));
}

function readExchange(value: unknown): Exchange {
  const { kind, from, to } = fields(value);
  if (typeof kind !== 'string' || typeof from !== 'string' || typeof to !== 'string') {
    return FIRST_KEPT.exchange;
  }
  if (!KINDS.includes(kind)) return FIRST_KEPT.exchange;
  const known = unitsOf(kind, null).map(({ id }) => id);
  // Which currencies there are is known only later.
  return known.length === 0 || (known.includes(from) && known.includes(to))
    ? { kind, from, to }
    : pairOf(kind);
}

/** What cannot be used of a saved text falls back by itself; null for a text of another program. */
function read(text: string): CalculatorKept | null {
  let found: unknown;
  try {
    found = JSON.parse(text);
  } catch {
    return null;
  }
  const saved = fields(found);
  if (saved.version !== 1) return null;
  const flag = (
    name: 'stacked' | 'converting' | 'history' | 'rad' | 'commas' | 'bits' | 'plain',
  ) => (typeof saved[name] === 'boolean' ? saved[name] : FIRST_KEPT[name]);
  const { places, memory, past, sliders } = saved;
  return {
    mode: MODES.find((mode) => mode === saved.mode) ?? FIRST_KEPT.mode,
    stacked: flag('stacked'),
    converting: flag('converting'),
    history: flag('history'),
    rad: flag('rad'),
    commas: flag('commas'),
    bits: flag('bits'),
    plain: flag('plain'),
    places:
      real(places) && Number.isInteger(places) && places >= 0 && places <= PLACES
        ? places
        : FIRST_KEPT.places,
    memory: real(memory) ? memory : null,
    exchange: readExchange(saved.exchange),
    formulas: readFormulas(saved.formulas),
    sliders: Object.fromEntries(
      Object.entries(fields(sliders)).flatMap(([name, number]) =>
        real(number) ? [[name, number]] : [],
      ),
    ),
    past: Array.isArray(past)
      ? past
          .map(readPast)
          .filter((sum) => sum !== null)
          .slice(0, MOST_PAST)
      : [],
  };
}

export const openKept = (port: StorePort): Kept<CalculatorKept> =>
  keepText(port, {
    read,
    write: (state) => JSON.stringify({ version: 1, ...state }),
    first: () => FIRST_KEPT,
    empty: FIRST_KEPT,
    unread: 'The history cannot be read, and is left as it is.',
  });

/** For a page or a test that keeps nothing. */
export const noKept = (): Kept<CalculatorKept> => ({
  ...createValue(FIRST_KEPT),
  flush: () => undefined,
  problem: createValue<Said | null>(null),
});
