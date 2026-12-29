/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { convertUnits, CURRENCY, KINDS, unitsOf, type CalculatorRates } from '../model/units.js';
import { FormulaError, namesIn, parse, type Node } from './parse.js';
import { compile, solve, type Formula, type Names } from './work.js';
import type { Phrase } from '../../../locale/phrase.js';

export type Curve =
  /** `y` for each `x`. */
  | { readonly kind: 'line'; readonly work: (x: number) => number }
  /** Everywhere this is nought, as for a circle. */
  | { readonly kind: 'around'; readonly work: Formula }
  /** A height above each point of the plane. */
  | { readonly kind: 'surface'; readonly work: Formula }
  /** Everywhere this is nought in space, as for a ball. */
  | { readonly kind: 'space'; readonly work: Formula };

export const isSolid = ({ kind }: Curve): boolean => kind === 'surface' || kind === 'space';

/** What is said about a line. */
export type Answer =
  | { readonly kind: 'none' }
  | { readonly kind: 'number'; readonly value: number; readonly sign?: string }
  | { readonly kind: 'curve'; readonly curve: Curve }
  | { readonly kind: 'roots'; readonly name: string; readonly roots: readonly number[] }
  | { readonly kind: 'truth'; readonly yes: boolean }
  | { readonly kind: 'problem'; readonly said: Phrase };

export interface Answered {
  readonly answer: Answer;
  /** Letters without a number: each has a slider. */
  readonly free: readonly string[];
}

const DEFINED = /^\s*(\p{L}[\p{L}\p{Nd}_]*)\s*(?:\(\s*(\p{L})\s*\))?\s*=(?!=)\s*(.*)$/su;
const LABEL = /^\s*[^:=]*:\s*/u;
const CONVERTED =
  /^(.*?[\d)\p{L}])\s*([\p{L}°$€£¥₴′″µ][\p{L}°/²³ ]*?)\s+(?:to|in|as|в)\s+(.+?)\s*$/su;
const AXES = new Set(['x', 'y']);
const SPACE = new Set(['x', 'y', 'z']);

const MONEY: Readonly<Record<string, string>> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₴': 'UAH',
};

interface Called {
  readonly kind: string;
  readonly id: string;
  readonly sign: string;
  readonly exact: boolean;
}

/** All units of this sign or this name, one or many. */
function unitsCalled(text: string, rates: CalculatorRates | null): readonly Called[] {
  const said = MONEY[text.trim()] ?? text.trim();
  const lower = said.toLowerCase();
  const metric = lower.replace(/meter/g, 'metre').replace(/liter/g, 'litre');
  const words = [lower, `${lower}s`, metric, `${metric}s`];
  return KINDS.flatMap((kind) =>
    unitsOf(kind, rates).flatMap(({ id, name, sign }) => {
      const word = name.toLowerCase().replace(/ \(us\)$/, '');
      const fits =
        words.includes(word) ||
        sign.toLowerCase().replace(/^°/, '') === lower ||
        (word === 'feet' && lower === 'foot') ||
        (word === 'inches' && lower === 'inch');
      return fits || sign === said ? [{ kind, id, sign, exact: sign === said }] : [];
    }),
  );
}

/** `5 km in miles`. Null for a line that is something else. */
function converted(
  text: string,
  count: (text: string) => number,
  rates: CalculatorRates | null,
): Answer | null {
  const found = CONVERTED.exec(text);
  if (!found) return null;
  const [, amount = '', from = '', to = ''] = found;
  const others = unitsCalled(to, rates);
  // `c` is the speed of light and also Celsius: what fits the other side is meant.
  const [pair] = unitsCalled(from, rates)
    .flatMap((one) =>
      others.flatMap((other) =>
        one.kind === other.kind
          ? [{ one, other, sure: Number(one.exact) + Number(other.exact) }]
          : [],
      ),
    )
    .sort((left, right) => right.sure - left.sure);
  if (!pair) return null;
  const { one, other } = pair;
  const { kind } = one;
  const value = convertUnits(count(amount), { kind, from: one.id, to: other.id }, rates);
  if (value === null) return null;
  return { kind: 'number', value, sign: kind === CURRENCY ? other.id : other.sign };
}

const NONE: Answer = { kind: 'none' };
const letter = (name: string): boolean => [...name].length === 1;

/**
 * Counts the lines from the top to the bottom. A line knows what those above it have named, `ans`
 * is the number before it and `total` all of them together.
 */
export function answer(
  lines: readonly string[],
  sliders: Readonly<Record<string, number>> = {},
  rates: CalculatorRates | null = null,
): readonly Answered[] {
  const numbers = new Map<string, number>();
  const functions = new Map<string, (given: number) => number>();
  const seen: number[] = [];

  const one = (written: string): Answered => {
    const free: string[] = [];
    const text = written.replace(LABEL, '').trim();
    if (text === '' || /^(#|\/\/)/.test(text)) return { answer: NONE, free };
    const known = (extra: readonly string[] = []): ReadonlyMap<string, 'number' | 'function'> =>
      new Map([
        ...[...numbers.keys(), ...extra].map((name) => [name, 'number'] as const),
        ...[...functions.keys()].map((name) => [name, 'function'] as const),
      ]);
    /** Names with their numbers; a single letter that has none gets a slider. */
    const namesFor = (nodes: readonly Node[], hold: ReadonlySet<string>): Names => {
      const all = new Map(numbers);
      for (const name of new Set(nodes.flatMap((node) => [...namesIn(node)]))) {
        if (all.has(name) || hold.has(name) || !letter(name)) continue;
        free.push(name);
        all.set(name, sliders[name] ?? 1);
      }
      return { numbers: all, functions };
    };
    const number = (value: number, keep = true): Answer => {
      if (keep && Number.isFinite(value)) seen.push(value);
      return { kind: 'number', value };
    };
    const drawn = (node: Node): Answer => {
      const work = compile(node, namesFor([node], AXES));
      if (namesIn(node).has('y') && !numbers.has('y')) {
        return { kind: 'curve', curve: { kind: 'surface', work } };
      }
      return { kind: 'curve', curve: { kind: 'line', work: (x) => work({ x, y: 0 }) } };
    };
    const height = (node: Node): Answer => ({
      kind: 'curve',
      curve: { kind: 'surface', work: compile(node, namesFor([node], AXES)) },
    });
    const turns = (node: Node): boolean => {
      const names = namesIn(node);
      return (names.has('x') && !numbers.has('x')) || (names.has('y') && !numbers.has('y'));
    };

    const change = converted(
      text,
      (amount) => {
        const node = parse(amount, known());
        return compile(node, namesFor([node], AXES))({ x: NaN, y: NaN });
      },
      rates,
    );
    if (change) {
      if (change.kind === 'number' && Number.isFinite(change.value)) seen.push(change.value);
      return { answer: change, free };
    }

    const [, name = '', given, body = ''] = DEFINED.exec(text) ?? [];
    if (name !== '' && given !== undefined && name !== 'x' && !numbers.has(name)) {
      const node = parse(body, known([given]));
      const names = namesFor([node], new Set([given]));
      // The letter of the function stands for `x` in it, whatever else is called so.
      const inside: Names = {
        functions,
        numbers: new Map([...names.numbers].filter(([other]) => other !== given && other !== 'x')),
      };
      const work = compile(rename(node, given), inside);
      const at = (x: number): number => work({ x, y: NaN });
      functions.set(name, at);
      return { answer: { kind: 'curve', curve: { kind: 'line', work: at } }, free };
    }
    if (name !== '' && !AXES.has(name) && given === undefined) {
      const node = parse(body, known());
      if (name === 'z' && turns(node)) return { answer: height(node), free };
      if (turns(node)) return { answer: drawn(node), free };
      const value = compile(node, namesFor([node], AXES))({ x: NaN, y: NaN });
      numbers.set(name, value);
      return { answer: number(value), free };
    }
    const sides = text.split(/={1,2}/);
    if (sides.length > 2) throw new FormulaError('There is more than one “=”');
    const [left = '', right] = sides;
    if (right === undefined) {
      const node = parse(text, known());
      if (turns(node)) return { answer: drawn(node), free };
      return { answer: number(compile(node, namesFor([node], AXES))({ x: NaN, y: NaN })), free };
    }
    const [one, other] = [parse(left, known()), parse(right, known())];
    // `y = …` is a curve like any other.
    if (one.kind === 'name' && one.name === 'y' && !namesIn(other).has('y')) {
      return { answer: drawn(other), free };
    }
    const both: Node = { kind: 'between', sign: '-', left: one, right: other };
    const names = namesIn(both);
    if ([...SPACE].every((axis) => names.has(axis) && !numbers.has(axis))) {
      const work = compile(both, namesFor([both], SPACE));
      return { answer: { kind: 'curve', curve: { kind: 'space', work } }, free };
    }
    if (names.has('y') && !numbers.has('y')) {
      const work = compile(both, namesFor([both], AXES));
      return { answer: { kind: 'curve', curve: { kind: 'around', work } }, free };
    }
    const unknown = [...names].filter((other) => !numbers.has(other));
    const wanted = unknown.includes('x') ? 'x' : unknown.length === 1 ? unknown[0] : undefined;
    if (wanted === undefined) {
      const work = compile(both, namesFor([both], AXES));
      const value = work({ x: NaN, y: NaN });
      return { answer: { kind: 'truth', yes: Math.abs(value) < 1e-9 }, free };
    }
    const work = compile(rename(both, wanted), namesFor([both], new Set([...AXES, wanted])));
    return {
      answer: { kind: 'roots', name: wanted, roots: solve((x) => work({ x, y: NaN })) },
      free,
    };
  };

  return lines.map((line) => {
    const last = seen.at(-1);
    if (last !== undefined) {
      numbers.set('ans', last);
      numbers.set(
        'total',
        seen.reduce((all, value) => all + value, 0),
      );
    }
    try {
      return one(line);
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error;
      return { answer: { kind: 'problem', said: error.said }, free: [] };
    }
  });
}

/** The same tree with `x` in the place of a name. */
function rename(node: Node, name: string): Node {
  if (name === 'x') return node;
  switch (node.kind) {
    case 'name':
      return node.name === name ? { kind: 'name', name: 'x' } : node;
    case 'number':
      return node;
    case 'call':
      return { ...node, given: node.given.map((one) => rename(one, name)) };
    case 'between':
      return { ...node, left: rename(node.left, name), right: rename(node.right, name) };
    case 'after':
    case 'minus':
      return { ...node, of: rename(node.of, name) };
  }
}
