/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import type { Tell } from '../../../locale/phrase.js';
import { keepText, type Kept } from '../../keep/kept.js';
import type { Attachment } from '../../notes/library/types.js';
import { readBlocks } from '../../notes/library/read.js';
import { newId, textBlock } from '../../notes/text/types.js';
import { add, sized } from './change.js';
import {
  MANNER,
  NO_STICKIES,
  PAPERS,
  type Manner,
  type StickiesLibrary,
  type Sticky,
} from './types.js';

export type StickiesStore = Kept<StickiesLibrary>;
type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const count = (value: unknown, or: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : or;

function readManner(value: unknown): Manner {
  const told = fields(value);
  return sized({
    paper: PAPERS.find((one) => one === told.paper) ?? MANNER.paper,
    above: told.above === true,
    clear: told.clear === true,
    width: count(told.width, MANNER.width),
    height: count(told.height, MANNER.height),
  });
}

function readSticky(value: unknown): readonly Sticky[] {
  const told = fields(value);
  const id = text(told.id);
  if (id === '' || !Array.isArray(told.blocks)) return [];
  const created = count(told.created, 0);
  return [
    {
      ...readManner(told),
      id,
      blocks: readBlocks(told.blocks),
      created,
      edited: count(told.edited, created),
      rolled: told.rolled === true,
    },
  ];
}

function readFile(value: unknown): readonly (readonly [string, Attachment])[] {
  const told = fields(value);
  const [id, name, mime, data] = [told.id, told.name, told.mime, told.data].map(text);
  if (!id || !mime || !data?.startsWith('data:')) return [];
  return [[id, { id, name: name ?? '', mime, data, size: count(told.size, 0) }]];
}

/** Takes what is good of saved notes; null where the text is none. */
export function readStickies(source: string): StickiesLibrary | null {
  let saved: Fields;
  try {
    saved = fields(JSON.parse(source));
  } catch {
    // The caller keeps the text, which another version may have written.
    return null;
  }
  if (!Array.isArray(saved.stickies)) return null;
  const read = saved.stickies.flatMap(readSticky);
  return {
    stickies: [...new Map(read.map((one) => [one.id, one])).values()],
    files: Object.fromEntries(Object.values(fields(saved.files)).flatMap(readFile)),
    manner: readManner(saved.manner),
  };
}

/** The notes that are there at the very first start: they say what can be done. */
export function firstStickies(t: Tell, now: number = Date.now()): StickiesLibrary {
  const line = (words: string, bold = false) =>
    textBlock('body', words === '' ? [] : [{ text: words, marks: bold ? { bold: true } : {} }]);
  const task = (words: string, checked: boolean) => ({
    ...textBlock('check', [{ text: words, marks: {} }]),
    id: newId(),
    checked,
  });
  const [one] = add(NO_STICKIES, now, {
    blocks: [
      line(t('Notes that stay on the desktop'), true),
      line(t('Double-click the title to roll a note up, and again to open it.')),
      line(t('Each has its own color, letters and pictures.')),
    ],
  });
  const [both] = add(one, now, {
    manner: { paper: 'blue' },
    blocks: [
      line(t('To Do'), true),
      task(t('Write the first note'), true),
      task(t('Drop a picture here'), false),
      task(t('Keep a note in front of all windows'), false),
    ],
  });
  return both;
}

export const openStickies = (
  port: StorePort,
  first: () => StickiesLibrary = () => NO_STICKIES,
): StickiesStore =>
  keepText(port, {
    read: readStickies,
    write: (library) => JSON.stringify(library),
    first,
    empty: NO_STICKIES,
    unread: 'The saved notes cannot be read. They are left alone, and new ones are not kept.',
  });
