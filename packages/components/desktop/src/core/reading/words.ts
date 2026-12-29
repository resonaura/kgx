/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Sample, Script } from './faces.js';
import type { Blot, Ink } from './ink.js';
import type { Place } from './port.js';
import type { RowOfInk } from './rows.js';
import { shapeOf, unlike, type Shape } from './shape.js';

/** A part that is a sign of its own, a part of one, or a cut through several that touch. */
interface Piece {
  readonly left: number;
  readonly right: number;
  readonly ids: ReadonlySet<number>;
}
export interface ReadWord {
  readonly text: string;
  /** From 0 for a sure one. */
  readonly doubt: number;
  readonly place: Place;
}

/** Signs that are more unlike than this are none. */
const WORST = 0.16;
/** No sign has more parts than this. */
const PARTS = 4;
/** Signs with parts beside each other that do not touch. */
const APART = new Set(['ы', 'Ы', '"', '%', '«', '»', '“', '”', 'fi', 'ff', 'ft', 'tt', '…']);
/** For any other sign a part more is rather another sign. */
const LOOSE = 0.028;
const SCRIPTS: readonly Script[] = ['latin', 'cyrillic'];

const rightOf = ({ x, width }: Place): number => x + width;

/** Dots and accents go with the letter that they stand over. */
function piecesOf(row: RowOfInk, ink: Ink): readonly Piece[] {
  const groups: { left: number; right: number; blots: Blot[] }[] = [];
  for (const one of row.blots) {
    const last = groups.at(-1);
    const shared = last ? Math.min(last.right, rightOf(one)) - Math.max(last.left, one.x) : 0;
    if (last && shared > Math.min(one.width, last.right - last.left) * 0.55) {
      last.left = Math.min(last.left, one.x);
      last.right = Math.max(last.right, rightOf(one));
      last.blots.push(one);
    } else groups.push({ left: one.x, right: rightOf(one), blots: [one] });
  }
  return groups.flatMap((group) => {
    const ids = new Set(group.blots.map(({ id }) => id));
    const cuts = cutsIn(group.left, group.right, ids, row, ink);
    return [group.left, ...cuts].map((left, at) => ({
      left,
      right: cuts[at] ?? group.right,
      ids,
    }));
  });
}

/** Letters that touch are cut where there is least of them. */
function cutsIn(
  left: number,
  right: number,
  ids: ReadonlySet<number>,
  row: RowOfInk,
  ink: Ink,
): readonly number[] {
  const { small } = row;
  if (right - left < small * 1.25) return [];
  const [top, bottom] = [Math.floor(row.y), Math.ceil(row.y + row.height)];
  const columns: number[] = [];
  for (let x = left; x < right; x += 1) {
    let sum = 0;
    for (let y = top; y < bottom; y += 1) if (ids.has(ink.owner[y * ink.width + x] ?? 0)) sum += 1;
    columns.push(sum);
  }
  const reach = Math.max(1, Math.round(small * 0.16));
  const found: { at: number; much: number }[] = [];
  for (let at = reach * 2; at < columns.length - reach * 2; at += 1) {
    const much = columns[at] ?? 0;
    if (much > small * 0.42) continue;
    const near = columns.slice(at - reach, at + reach + 1);
    if (near.some((one, to) => one < much || (one === much && to < reach))) continue;
    found.push({ at: left + at, much });
  }
  return found.map(({ at }) => at);
}

interface Way {
  readonly cost: number;
  readonly text: string;
}

export class Reader {
  private readonly shapes = new Map<string, Shape | null>();

  constructor(
    private readonly ink: Ink,
    private readonly row: RowOfInk,
    private readonly samples: Readonly<Record<Script, readonly Sample[]>>,
  ) {}

  /** The words of the row; `before` is the script of the lines above it. */
  words(before: Script): { readonly words: readonly ReadWord[]; readonly script: Script } {
    const { small } = this.row;
    const pieces = piecesOf(this.row, this.ink);
    const gaps = pieces.slice(1).map((one, at) => one.left - (pieces[at]?.right ?? 0));
    const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
    const space = Math.max(small * 0.36, Math.min(small * 0.8, usual * 2.2));
    const words: Piece[][] = [];
    pieces.forEach((one, at) => {
      const word = words.at(-1);
      if (word && (gaps[at - 1] ?? 0) < space) word.push(one);
      else words.push([one]);
    });
    const read = words.map((word) => ({
      word,
      ways: SCRIPTS.map((script) => this.best(word, script)),
    }));
    // Many letters are the same in both scripts: the rest of the line tells which one it is.
    const [latin = 0, cyrillic = 0] = SCRIPTS.map((_, at) =>
      read.reduce((sum, { ways }) => sum + (ways[at]?.cost ?? 0), 0),
    );
    // A few letters tell nothing by themselves.
    const sure = Math.abs(latin - cyrillic) > 0.05;
    const script = sure ? (latin < cyrillic ? 'latin' : 'cyrillic') : before;
    const lean = script === 'latin' ? 0.012 : -0.012;
    const found = read.map(({ word, ways: [a, b] }) => {
      const way = !a || !b ? (a ?? b) : a.cost - lean * word.length <= b.cost ? a : b;
      const left = Math.min(...word.map((one) => one.left));
      const right = Math.max(...word.map((one) => one.right));
      return {
        text: way?.text ?? '',
        doubt: (way?.cost ?? 1) / Math.max(1, way?.text.length ?? 1),
        place: { x: left, y: this.row.y, width: right - left, height: this.row.height },
      };
    });
    return { words: found, script };
  }

  /** The cheapest way to read the pieces as signs of a script. */
  private best(word: readonly Piece[], script: Script): Way {
    const ways: Way[] = [{ cost: 0, text: '' }];
    for (let end = 1; end <= word.length; end += 1) {
      let best: Way = { cost: Infinity, text: '' };
      for (let from = Math.max(0, end - PARTS); from < end; from += 1) {
        const before = ways[from];
        if (!before || before.cost >= best.cost) continue;
        const shape = this.shape(word.slice(from, end));
        if (!shape) continue;
        const parts = new Set(word.slice(from, end).map(({ ids }) => ids)).size;
        const { sign, away } = this.sign(shape, script, parts);
        // A wide sign counts for more than a thin one, or thin ones would win.
        const cost = before.cost + away * (0.45 + shape.wide) + 0.006;
        if (cost < best.cost) best = { cost, text: before.text + sign };
      }
      ways.push(best);
    }
    return ways.at(-1) ?? { cost: Infinity, text: '' };
  }

  private sign(
    shape: Shape,
    script: Script,
    parts: number,
  ): { readonly sign: string; readonly away: number } {
    let [sign, away] = ['', WORST];
    for (const one of this.samples[script]) {
      const more = one.rare + (parts > 1 && !APART.has(one.sign) ? LOOSE * (parts - 1) : 0);
      if (more >= away) continue;
      const now = unlike(shape, one, away - more) + more;
      if (now >= away) continue;
      away = now;
      sign = one.sign;
    }
    // What is no sign at all is left out, and costs most.
    return { sign, away: sign === '' ? WORST * 1.5 : away };
  }

  private shape(pieces: readonly Piece[]): Shape | null {
    const left = Math.min(...pieces.map((one) => one.left));
    const right = Math.max(...pieces.map((one) => one.right));
    const { row, ink } = this;
    if (right - left > row.small * 2.6) return null;
    const ids = new Set(pieces.flatMap((one) => [...one.ids]));
    const key = `${left} ${right} ${[...ids].join()}`;
    const known = this.shapes.get(key);
    if (known !== undefined) return known;
    const mine = (x: number, y: number): boolean => ids.has(ink.owner[y * ink.width + x] ?? 0);
    let [x0, x1, y0, y1] = [right, left, row.y + row.height, row.y];
    for (let y = row.y; y < row.y + row.height; y += 1)
      for (let x = left; x < right; x += 1) {
        if (!mine(x, y)) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
    const made =
      x1 <= x0
        ? null
        : shapeOf(
            (x, y) => (mine(x, y) ? (ink.depth[y * ink.width + x] ?? 0) : 0),
            { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
            row.base,
            row.small,
          );
    this.shapes.set(key, made);
    return made;
  }
}
