/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { factorial } from '../model/functions.js';
import { CONSTANTS, FormulaError, FUNCTIONS, power, type Node } from './parse.js';

/** The numbers that go along the axes: a flat graph has no third one. */
export interface Point {
  x: number;
  y: number;
  z?: number;
}
export type Formula = (at: Point) => number;

/** What the person has named before this line. */
export interface Names {
  readonly numbers: ReadonlyMap<string, number>;
  readonly functions: ReadonlyMap<string, (given: number) => number>;
}

const isShare = (node: Node): boolean => node.kind === 'after' && node.sign === '%';

/** Makes one function of a tree, so that a graph does not walk the tree for each of its points. */
export function compile(node: Node, names: Names): Formula {
  switch (node.kind) {
    case 'number': {
      const { value } = node;
      return () => value;
    }
    case 'name': {
      const { name } = node;
      const value = names.numbers.get(name) ?? CONSTANTS[name];
      if (value !== undefined) return () => value;
      if (name === 'x') return (at) => at.x;
      if (name === 'y') return (at) => at.y;
      if (name === 'z') return (at) => at.z ?? NaN;
      throw new FormulaError('“{name}” is not known yet', { name });
    }
    case 'minus': {
      const of = compile(node.of, names);
      return (at) => -of(at);
    }
    case 'after': {
      const of = compile(node.of, names);
      if (node.sign === '!') return (at) => factorial(of(at));
      const by = node.sign === '%' ? 1 / 100 : Math.PI / 180;
      return (at) => of(at) * by;
    }
    case 'call': {
      const given = node.given.map((one) => compile(one, names));
      const [first] = given;
      const own = names.functions.get(node.name);
      if (own && first && given.length === 1) return (at) => own(first(at));
      const [least, most, work] = FUNCTIONS[node.name] ?? [1, 1, undefined];
      if (!work || given.length < least || given.length > most) {
        throw new FormulaError(
          least === most
            ? 'Numbers that “{name}” takes: {count}'
            : 'Numbers that “{name}” takes: {count} or more',
          { name: node.name, count: least },
        );
      }
      if (first && given.length === 1) return (at) => work([first(at)]);
      return (at) => work(given.map((one) => one(at)));
    }
    case 'between': {
      const left = compile(node.left, names);
      const right = compile(node.right, names);
      switch (node.sign) {
        case '+':
          // `100 + 15%` takes the share of what is before the sign.
          return isShare(node.right)
            ? (at) => left(at) * (1 + right(at))
            : (at) => left(at) + right(at);
        case '-':
          return isShare(node.right)
            ? (at) => left(at) * (1 - right(at))
            : (at) => left(at) - right(at);
        case '*':
          return (at) => left(at) * right(at);
        case '/':
          return (at) => left(at) / right(at);
        case '^':
          return (at) => power(left(at), right(at));
        case 'mod':
          return (at) => {
            const by = right(at);
            return ((left(at) % by) + by) % by;
          };
      }
    }
  }
}

const near = (value: number): number => {
  const short = Number(value.toPrecision(10));
  return Math.abs(short) < 1e-10 ? 0 : short;
};

/** Halves the part in which the sign changes; null where it is a jump and no root. */
function halve(work: (x: number) => number, from: number, to: number): number | null {
  let [low, high] = [from, to];
  const start = work(low);
  const size = Math.max(Math.abs(start), Math.abs(work(high)));
  for (let step = 0; step < 80; step += 1) {
    const middle = (low + high) / 2;
    const value = work(middle);
    if (value === 0) return middle;
    if (Math.sign(value) === Math.sign(start)) low = middle;
    else high = middle;
  }
  const root = (low + high) / 2;
  return Math.abs(work(root)) <= size * 1e-6 + 1e-9 ? root : null;
}

/** Finds where a curve only touches nought between three points. */
function touch(work: (x: number) => number, from: number, to: number): number | null {
  let [low, high] = [from, to];
  for (let step = 0; step < 100; step += 1) {
    const one = low + (high - low) / 3;
    const other = high - (high - low) / 3;
    if (Math.abs(work(one)) < Math.abs(work(other))) high = other;
    else low = one;
  }
  const root = (low + high) / 2;
  // A square is flat at its root, so that only half of the figures are sure.
  const sure = [Number(root.toPrecision(6)), root].find((x) => Math.abs(work(x)) < 1e-10);
  return sure ?? null;
}

/** Where a function is nought, among these points. */
function rootsAmong(work: (x: number) => number, points: readonly number[]): readonly number[] {
  const found: number[] = [];
  const values = points.map(work);
  const add = (root: number | null): void => {
    if (root === null) return;
    const short = near(root);
    if (!found.some((other) => Math.abs(other - short) <= 1e-6 * Math.max(1, Math.abs(short)))) {
      found.push(short);
    }
  };
  for (let at = 0; at < points.length; at += 1) {
    const [x = 0, value = NaN] = [points[at], values[at]];
    const [after, next = NaN] = [points[at + 1], values[at + 1]];
    if (value === 0) add(x);
    else if (after !== undefined && value * next < 0 && Number.isFinite(value * next))
      add(halve(work, x, after));
    const [before, last = NaN] = [points[at - 1], values[at - 1]];
    const size = Math.abs(value);
    if (
      before !== undefined &&
      after !== undefined &&
      last * value > 0 &&
      value * next > 0 &&
      size <= Math.abs(last) &&
      size <= Math.abs(next)
    ) {
      add(touch(work, before, after));
    }
  }
  return found.sort((one, other) => one - other);
}

const between = (from: number, to: number, count: number): readonly number[] =>
  Array.from({ length: count + 1 }, (_, at) => from + ((to - from) * at) / count);
/** Close together around nought and wide apart far from it. */
const NEAR = between(-100, 100, 8000).map((x) => Number(x.toFixed(6)));
const FAR = between(2, 9, 400).map((to) => 10 ** to);

export function solve(work: (x: number) => number): readonly number[] {
  const close = rootsAmong(work, NEAR);
  if (close.length > 0) return close;
  return [...rootsAmong(work, FAR.map((x) => -x).reverse()), ...rootsAmong(work, FAR)];
}

/** What is worth a mark on a curve: where it is nought, and where it turns. */
export function marksOf(
  work: (x: number) => number,
  from: number,
  to: number,
): readonly { readonly x: number; readonly y: number; readonly what: 'zero' | 'turn' }[] {
  const points = between(from, to, 600);
  const step = (to - from) * 1e-5;
  const slope = (x: number): number => (work(x + step) - work(x - step)) / (2 * step);
  const zeros = rootsAmong(work, points).map((x) => ({ x, y: 0, what: 'zero' as const }));
  const turns = rootsAmong(slope, points).flatMap((root) => {
    const x = Number(root.toPrecision(6));
    const y = work(x);
    // A straight line has no turn, though its slope may be nought everywhere.
    const turns = slope(x - 50 * step) * slope(x + 50 * step) < 0;
    return Number.isFinite(y) && turns ? [{ x, y: near(y), what: 'turn' as const }] : [];
  });
  return [...zeros, ...turns.filter(({ x }) => !zeros.some((zero) => Math.abs(zero.x - x) < step))];
}
