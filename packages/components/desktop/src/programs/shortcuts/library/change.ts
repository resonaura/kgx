/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { copied, type Steps } from './steps.js';
import { newId, MOST_RUNS, type Library, type RunRecord, type Shortcut } from './types.js';

export const PLACES = ['all', 'share', 'quick', 'menu', 'automations', 'runs', 'gallery'] as const;
export type Place = (typeof PLACES)[number] | `folder:${string}`;
const FOLDER = 'folder:';
export const folderOf = (place: Place): string | null =>
  place.startsWith(FOLDER) ? place.slice(FOLDER.length) : null;
export const placeOf = (folder: string): Place => `folder:${folder}`;

/** The shortcuts of a place, or those that a search finds everywhere. */
export function shownIn(library: Library, place: Place, query: string): readonly Shortcut[] {
  const wanted = query.trim().toLocaleLowerCase();
  if (wanted !== '')
    return library.shortcuts.filter(({ name }) => name.toLocaleLowerCase().includes(wanted));
  const folder = folderOf(place);
  if (folder !== null) return library.shortcuts.filter((one) => one.folder === folder);
  switch (place) {
    case 'share':
      return library.shortcuts.filter(({ share }) => share);
    case 'quick':
      return library.shortcuts.filter(({ quickAction }) => quickAction);
    case 'menu':
      return library.shortcuts.filter(({ menuBar }) => menuBar);
    default:
      return library.shortcuts;
  }
}

/** A name that no other shortcut has: `Tea Timer 2`. */
export function freeName(library: Library, wanted: string): string {
  const taken = new Set(library.shortcuts.map(({ name }) => name));
  if (!taken.has(wanted)) return wanted;
  const stem = wanted.replace(/ \d+$/, '');
  let count = 2;
  while (taken.has(`${stem} ${count}`)) count += 1;
  return `${stem} ${count}`;
}

export const changed = (
  library: Library,
  id: string,
  how: Partial<Omit<Shortcut, 'id'>>,
): Library => ({
  ...library,
  shortcuts: library.shortcuts.map((one) => (one.id === id ? { ...one, ...how } : one)),
});

export function added(library: Library, shortcut: Shortcut): Library {
  return {
    ...library,
    shortcuts: [{ ...shortcut, name: freeName(library, shortcut.name) }, ...library.shortcuts],
  };
}

/** One like another, with nothing in common. The keys stay with the first. */
export function twin({ keys: _keys, ran: _ran, ...shortcut }: Shortcut, now: number): Shortcut {
  const steps: Steps = copied(shortcut.steps);
  return { ...shortcut, id: newId(), steps, created: now, edited: now };
}

export const removed = (library: Library, id: string): Library => ({
  ...library,
  shortcuts: library.shortcuts.filter((one) => one.id !== id),
  automations: library.automations.filter(({ shortcut }) => shortcut !== id),
});

/** The folder goes, and what was in it stays. */
export const withoutFolder = (library: Library, id: string): Library => ({
  ...library,
  folders: library.folders.filter((one) => one.id !== id),
  shortcuts: library.shortcuts.map((one) => {
    if (one.folder !== id) return one;
    const { folder: _folder, ...rest } = one;
    return rest;
  }),
});

export const noted = (library: Library, record: RunRecord): Library => ({
  ...library,
  runs: [record, ...library.runs].slice(0, MOST_RUNS),
  shortcuts: library.shortcuts.map((one) =>
    one.id === record.shortcut ? { ...one, ran: record.at } : one,
  ),
});

/** Puts a shortcut before another one, or at the end. */
export function movedTo(library: Library, id: string, before: string | null): Library {
  const one = library.shortcuts.find((each) => each.id === id);
  if (!one || id === before) return library;
  const rest = library.shortcuts.filter((each) => each.id !== id);
  const at = before === null ? rest.length : rest.findIndex((each) => each.id === before);
  return { ...library, shortcuts: rest.toSpliced(at < 0 ? rest.length : at, 0, one) };
}
