/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Attachment } from '../../notes/library/types.js';
import { blockText } from '../../notes/text/runs.js';
import { newId, textBlock, type Block } from '../../notes/text/types.js';
import { LEAST, MOST, PAPERS, type Manner, type StickiesLibrary, type Sticky } from './types.js';

const within = (value: number, least: number, most: number): number =>
  Math.round(Math.max(least, Math.min(most, value)));

/** A size that a note may have. */
export const sized = <Of extends Pick<Manner, 'width' | 'height'>>(one: Of): Of => ({
  ...one,
  width: within(one.width, LEAST.width, MOST.width),
  height: within(one.height, LEAST.height, MOST.height),
});

export function add(
  library: StickiesLibrary,
  now: number,
  given: { readonly blocks?: readonly Block[]; readonly manner?: Partial<Manner> } = {},
): readonly [StickiesLibrary, string] {
  const id = newId();
  const sticky: Sticky = {
    ...sized({ ...library.manner, ...given.manner }),
    id,
    blocks: given.blocks ?? [textBlock('body')],
    created: now,
    edited: now,
    rolled: false,
  };
  return [{ ...library, stickies: [...library.stickies, sticky] }, id];
}

export function change(
  library: StickiesLibrary,
  id: string,
  how: (sticky: Sticky) => Sticky,
): StickiesLibrary {
  const stickies = library.stickies.map((one) => (one.id === id ? how(one) : one));
  return stickies.every((one, at) => one === library.stickies[at])
    ? library
    : { ...library, stickies };
}

/** Takes a note away, and the pictures that no other note has. */
export function remove(library: StickiesLibrary, id: string): StickiesLibrary {
  const stickies = library.stickies.filter((one) => one.id !== id);
  const used = new Set(
    stickies.flatMap(({ blocks }) =>
      blocks.flatMap((block) => (block.type === 'file' ? [block.file] : [])),
    ),
  );
  const files = Object.fromEntries(
    Object.entries(library.files).filter(([file]) => used.has(file)),
  );
  return { ...library, stickies, files };
}

export const addFile = (library: StickiesLibrary, file: Attachment): StickiesLibrary => ({
  ...library,
  files: { ...library.files, [file.id]: file },
});

export const isEmpty = ({ blocks }: Pick<Sticky, 'blocks'>): boolean =>
  blocks.every((block) => block.type === 'text' && blockText(block).trim() === '');

const firstLine = ({ blocks }: Sticky): string =>
  blocks
    .map((block) => blockText(block).trim())
    .find((line) => line !== '')
    ?.slice(0, 60)
    .trim() ?? '';

/**
 * The titles of the windows: the first line of each. No two are alike, for the desktop finds the
 * place of a window by its title when it comes back.
 */
export function titlesOf(
  { stickies }: Pick<StickiesLibrary, 'stickies'>,
  untitled: string,
): ReadonlyMap<string, string> {
  const taken = new Set<string>();
  return new Map(
    stickies.map((sticky) => {
      const line = firstLine(sticky) || untitled;
      let title = line;
      for (let count = 2; taken.has(title); count += 1) title = `${line} ${count}`;
      taken.add(title);
      return [sticky.id, title];
    }),
  );
}

export const ORDERS = ['paper', 'content', 'date', 'place'] as const;
export type Order = (typeof ORDERS)[number];

/** The place of each note in the row. Those with the same one keep the order that they lie in. */
export function placesBy(
  { stickies }: Pick<StickiesLibrary, 'stickies'>,
  order: Order,
  compare: (one: string, other: string) => number = (one, other) => one.localeCompare(other),
): ReadonlyMap<string, number> {
  if (order === 'place') return new Map(stickies.map(({ id }) => [id, 0]));
  if (order === 'paper')
    return new Map(stickies.map(({ id, paper }) => [id, PAPERS.indexOf(paper)]));
  const sorted = stickies.toSorted((one, other) =>
    order === 'date' ? other.edited - one.edited : compare(firstLine(one), firstLine(other)),
  );
  return new Map(sorted.map(({ id }, at) => [id, at]));
}
