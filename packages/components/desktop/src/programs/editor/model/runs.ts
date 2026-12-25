/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Block, Marks, Run } from './types.js';

const MARK_KEYS = [
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'color',
  'customColor',
  'highlight',
  'font',
  'size',
  'link',
] as const;

export const sameMarks = (a: Marks, b: Marks): boolean =>
  MARK_KEYS.every((key) => a[key] === b[key]);

export const textOf = (runs: readonly Run[]): string => runs.map(({ text }) => text).join('');

export const blockText = (block: Block): string =>
  block.type === 'text' ? textOf(block.runs) : '';

export const lengthOf = (block: Block): number =>
  block.type === 'text' ? textOf(block.runs).length : 1;

/** Normalizes runs by dropping empty entries and merging adjacent runs with equal marks. */
export function joinRuns(...parts: readonly (readonly Run[])[]): readonly Run[] {
  const joined: Run[] = [];
  for (const run of parts.flat()) {
    if (run.text === '') continue;
    const prev = joined.at(-1);
    if (prev && sameMarks(prev.marks, run.marks)) {
      joined[joined.length - 1] = { ...prev, text: prev.text + run.text };
    } else {
      joined.push(run);
    }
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

/** Returns the active marks inherited when typing at offset `at`. */
export function marksAt(runs: readonly Run[], at: number): Marks {
  let start = 0;
  for (const { text, marks } of runs) {
    start += text.length;
    if (at <= start) {
      if (at < start || marks.link === undefined) return marks;
      const { link: _link, ...rest } = marks;
      return rest;
    }
  }
  return {};
}

/** Sets a mark key or deletes it when `value` is `undefined`. */
export function withMark<Key extends keyof Marks>(
  marks: Marks,
  key: Key,
  value: Marks[Key] | undefined,
): Marks {
  const { [key]: _old, ...rest } = marks;
  return value === undefined ? rest : { ...rest, [key]: value };
}

export { MARK_KEYS };
