/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../locale/messages.js';
import { COMMANDS, keyLabel, type Command } from './commands.js';
import { rotorItems, type Area, type Item } from './read/walk.js';
import type { RotorKind } from './settings.js';
import { itemWords, type Words } from './speak/words.js';

export interface ListRow {
  readonly label: string;
  readonly detail?: string;
  readonly run: () => void;
}
export interface ReaderList {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly ListRow[];
}
/** The lists that are open over the screen, the one that is shown, and the row that is chosen. */
export interface OpenLists {
  readonly lists: readonly ReaderList[];
  readonly list: number;
  readonly row: number;
}

export const ROTOR_NAMES: Readonly<Record<RotorKind, Message>> = {
  headings: 'Headings',
  links: 'Links',
  controls: 'Controls',
  fields: 'Text Fields',
  images: 'rotorImages',
  lists: 'Lists and Tables',
  landmarks: 'Groups',
};

/** Only the lists that have something in them. */
export function rotorLists(
  area: Area,
  kinds: readonly RotorKind[],
  t: Words,
  go: (item: Item) => void,
): readonly ReaderList[] {
  return kinds.flatMap((kind) => {
    const rows = rotorItems(area, kind).map((item) => ({
      label: itemWords(item, t, 'low').join(', '),
      run: () => go(item),
    }));
    return rows.length === 0 ? [] : [{ id: kind, title: t(ROTOR_NAMES[kind]), rows }];
  });
}

export const commandList = (t: Words, run: (command: Command) => void): ReaderList => ({
  id: 'commands',
  title: t('Commands'),
  rows: COMMANDS.filter(({ id }) => id !== 'commands').map(({ id, label, keys }) => ({
    label: t(label),
    ...(keys[0] === undefined ? {} : { detail: keyLabel(keys[0], t('space')) }),
    run: () => run(id),
  })),
});

/** Goes on in the lists; from the last row on to the first. */
export function moveIn(open: OpenLists, way: string): OpenLists {
  const { lists, list, row } = open;
  const rows = lists[list]?.rows.length ?? 0;
  const turn = (at: number, count: number): number => (count === 0 ? 0 : (at + count) % count);
  switch (way) {
    case 'left':
    case 'right':
      return { ...open, list: turn(list + (way === 'left' ? -1 : 1), lists.length), row: 0 };
    case 'up':
    case 'down':
      return { ...open, row: turn(row + (way === 'up' ? -1 : 1), rows) };
    case 'first':
      return { ...open, row: 0 };
    case 'last':
      return { ...open, row: Math.max(0, rows - 1) };
    default:
      return open;
  }
}
