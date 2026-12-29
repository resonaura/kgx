/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TOGGLES, type Block, type Marks, type Run } from './types.js';

const KEYS = [...TOGGLES, 'highlight', 'link', 'face', 'scale', 'ink'] as const;

export const sameMarks = (a: Marks, b: Marks): boolean => KEYS.every((key) => a[key] === b[key]);

export const textOf = (runs: readonly Run[]): string => runs.map(({ text }) => text).join('');

/** The letters of a block, or nothing for one that has none. */
export const blockText = (block: Block): string =>
  block.type === 'text' ? textOf(block.runs) : '';

/** How many places after the first one a block has. */
export const lengthOf = (block: Block): number =>
  block.type === 'text' ? textOf(block.runs).length : 1;

/** Runs without empty ones, and one where two next to each other look the same. */
export function joinRuns(...parts: readonly (readonly Run[])[]): readonly Run[] {
  const joined: Run[] = [];
  for (const run of parts.flat()) {
    if (run.text === '') continue;
    const before = joined.at(-1);
    if (before && sameMarks(before.marks, run.marks)) {
      joined[joined.length - 1] = { ...before, text: before.text + run.text };
    } else joined.push(run);
  }
  return joined;
}

export function sliceRuns(runs: readonly Run[], from: number, to = Infinity): readonly Run[] {
  let start = 0;
  const parts: Run[] = [];
  for (const run of runs) {
    const text = run.text.slice(Math.max(0, from - start), Math.max(0, to - start));
    if (text !== '') parts.push({ ...run, text });
    start += run.text.length;
  }
  return parts;
}

/** Changes the look of the letters between two places. */
export const markRuns = (
  runs: readonly Run[],
  from: number,
  to: number,
  change: (marks: Marks) => Marks,
): readonly Run[] =>
  joinRuns(
    sliceRuns(runs, 0, from),
    sliceRuns(runs, from, to).map(({ text, marks }) => ({ text, marks: change(marks) })),
    sliceRuns(runs, to),
  );

/** The look that a letter written at this place takes: that of the letter before it. */
export function marksAt(runs: readonly Run[], at: number): Marks {
  let start = 0;
  for (const { text, marks } of runs) {
    start += text.length;
    if (at <= start) {
      // A link ends where its last letter does.
      if (at < start || marks.link === undefined) return marks;
      const { link: _link, ...rest } = marks;
      return rest;
    }
  }
  return {};
}

/** Marks with one of them set, or taken away where the value is `undefined`. */
export function withMark<Key extends keyof Marks>(
  marks: Marks,
  key: Key,
  value: Marks[Key] | undefined,
): Marks {
  const { [key]: _before, ...rest } = marks;
  return value === undefined ? rest : { ...rest, [key]: value };
}
