/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TIME_LOCALE, type TimeLocale } from '../../../locale/state.js';
import { formatMoment, formatSystemDate, formatSystemTime } from '../../../locale/system.js';
import { blockText } from '../text/runs.js';
import {
  ALL,
  FIRST_FOLDER,
  TRASH,
  type Library,
  type Note,
  type Rule,
  type Sort,
} from './types.js';
import { inEnglish, type Tell } from '../../../locale/phrase.js';

const TAG = /(?<![\p{L}\d#&/])#(\p{L}[\p{L}\d_-]*)/gu;

export const tagsOf = (note: Note): readonly string[] => [
  ...new Set(
    note.blocks.flatMap((block) =>
      [...blockText(block).matchAll(TAG)].map((found) => (found[1] ?? '').toLowerCase()),
    ),
  ),
];

/** The first line that has something in it. */
export function titleOf({ blocks }: Pick<Note, 'blocks'>): string {
  for (const block of blocks) {
    const text = blockText(block).trim();
    if (text !== '') return text;
  }
  return 'New Note';
}

/** What a list shows of a note below its title. */
export function excerptOf(
  note: Note,
  library: Pick<Library, 'files'>,
  t: Tell = inEnglish,
): string {
  if (note.sealed) return t('Locked');
  let title = true;
  for (const block of note.blocks) {
    const raw = blockText(block).replaceAll('\ufffc', '').trim();
    if (block.type === 'table') {
      const cells = block.rows.flat().filter((cell) => cell !== '');
      if (cells.length > 0) return cells.join(' ');
    }
    // Skip raw markdown image/attachment syntax so sidebar snippets stay readable.
    const text = raw.replace(/^!\[([^\]]*)\]\([^)]*\)$/, '').trim();
    if (text === '') continue;
    if (title) title = false;
    else return text;
  }
  const files = note.blocks.flatMap((block) => (block.type === 'file' ? [block.file] : []));
  if (files.length > 1) return t('Attachments: {count}', { count: files.length });
  const [file] = files;
  return file === undefined
    ? t('No additional text')
    : (library.files[file]?.name ?? t('Attachments: {count}', { count: 1 }));
}

const RECENT = 7 * 86_400_000;

function fits(note: Note, rule: Rule, now: number): boolean {
  if (rule.startsWith('tag:')) return tagsOf(note).includes(rule.slice(4).toLowerCase());
  switch (rule) {
    case 'recent':
      return now - note.edited < RECENT;
    case 'checklists':
      return note.blocks.some((block) => block.type === 'text' && block.kind === 'check');
    case 'attachments':
      return note.blocks.some(({ type }) => type === 'file');
    case 'pinned':
      return note.pinned;
    case 'locked':
      return note.sealed !== undefined;
    default:
      return false;
  }
}

/** The notes of a place of the sidebar: a folder, a smart one, all, a tag or the deleted ones. */
export function notesIn(library: Library, place: string, now: number): readonly Note[] {
  if (place === TRASH) return library.notes.filter(({ deleted }) => deleted !== undefined);
  const kept = library.notes.filter(({ deleted }) => deleted === undefined);
  if (place === ALL) return kept;
  const folder = library.folders.find(({ id }) => id === place);
  const rule = folder?.rule ?? (place.startsWith('tag:') ? (place as Rule) : undefined);
  if (rule) return kept.filter((note) => fits(note, rule, now));
  return kept.filter((note) => note.folder === place);
}

/** What the place is called. The names that the system gave are said by `localize`. */
export function placeName(
  library: Library,
  place: string,
  localize: (name: string) => string = (name) => name,
): string {
  if (place === ALL) return localize('All Notes');
  if (place === TRASH) return localize('Recently Deleted');
  if (place.startsWith('tag:')) return `#${place.slice(4)}`;
  const folder = library.folders.find(({ id }) => id === place);
  if (!folder) return placeName(library, FIRST_FOLDER, localize);
  return folder.rule || folder.id === FIRST_FOLDER ? localize(folder.name) : folder.name;
}

export function allTags(library: Library): readonly string[] {
  const kept = library.notes.filter(({ deleted }) => deleted === undefined);
  return [...new Set(kept.flatMap(tagsOf))].sort((a, b) => a.localeCompare(b));
}

/** Notes that have all the words, wherever they are in them. */
export function search(notes: readonly Note[], query: string, library: Library): readonly Note[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return notes;
  return notes.filter((note) => {
    const text = note.blocks
      .map((block) =>
        block.type === 'text'
          ? blockText(block)
          : block.type === 'table'
            ? block.rows.flat().join(' ')
            : (library.files[block.file]?.name ?? ''),
      )
      .join('\n')
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function sorted(notes: readonly Note[], sort: Sort): readonly Note[] {
  return notes.toSorted((a, b) =>
    sort === 'title'
      ? titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true })
      : b[sort] - a[sort],
  );
}

export interface Group {
  readonly label: string;
  readonly notes: readonly Note[];
}

const startOfDay = (time: number): number => new Date(time).setHours(0, 0, 0, 0);

/** The heading that a day comes under. */
export function dayGroup(time: number, now: number, system: TimeLocale = TIME_LOCALE): string {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Previous 7 Days';
  if (days < 30) return 'Previous 30 Days';
  const date = new Date(time);
  return date.getFullYear() === new Date(now).getFullYear()
    ? formatMoment(system, time, { month: 'long' })
    : String(date.getFullYear());
}

/** Notes under their headings: pinned ones first, then by day where that is wanted. */
export function groupsOf(
  notes: readonly Note[],
  library: Library,
  now: number,
  system?: TimeLocale,
): readonly Group[] {
  const { sort, grouped } = library.preferences;
  const inOrder = sorted(notes, sort);
  const pinned = inOrder.filter((note) => note.pinned);
  const rest = inOrder.filter((note) => !note.pinned);
  const groups: { label: string; notes: Note[] }[] = [];
  for (const note of rest) {
    const label = grouped && sort !== 'title' ? dayGroup(note[sort], now, system) : '';
    const last = groups.at(-1);
    if (last?.label === label) last.notes.push(note);
    else groups.push({ label, notes: [note] });
  }
  const [first] = groups;
  if (pinned.length === 0) return groups;
  if (first?.label === '') first.label = 'Notes';
  return [{ label: 'Pinned', notes: pinned }, ...groups];
}

/** The time of a note in a list: an hour today, a day of the last week, or a date. */
export function shortTime(time: number, now: number, system: TimeLocale = TIME_LOCALE): string {
  const days = Math.round((startOfDay(now) - startOfDay(time)) / 86_400_000);
  if (days <= 0) return formatSystemTime(system, new Date(time));
  if (days === 1) return 'Yesterday';
  if (days < 7) return formatMoment(system, time, { weekday: 'long' });
  return formatSystemDate(system, new Date(time));
}
