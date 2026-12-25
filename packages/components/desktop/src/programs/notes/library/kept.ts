/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { keepIn, listChange } from '../../keep/kept.js';
import { aged } from './change.js';
import type { NotesStore } from './store.js';
import { EMPTY, type Library, type NotesChange, type NotesRepository } from './types.js';

/** What is another in `after`. A library is never changed in place, so equal parts are the same. */
export function changeBetween(before: Library, after: Library): NotesChange | null {
  if (before === after) return null;
  const notes = listChange(before.notes, after.notes);
  const files = listChange(Object.values(before.files), Object.values(after.files));
  const change: NotesChange = {
    ...(before.folders === after.folders ? {} : { folders: after.folders }),
    ...(notes.put.length > 0 ? { notes: notes.put } : {}),
    ...(notes.gone.length > 0 ? { goneNotes: notes.gone } : {}),
    ...(files.put.length > 0 ? { files: files.put } : {}),
    ...(files.gone.length > 0 ? { goneFiles: files.gone } : {}),
    ...(before.preferences === after.preferences ? {} : { preferences: after.preferences }),
  };
  return Object.keys(change).length > 0 ? change : null;
}

export interface KeptNotesOptions {
  /** What a new person finds. */
  readonly first?: () => Library;
  readonly now?: () => number;
}

const NOTHING: Library = { ...EMPTY, folders: [], preferences: { ...EMPTY.preferences } };

/** The library over a repository. */
export const openKeptNotes = (
  repository: NotesRepository,
  { first = () => EMPTY, now = Date.now }: KeptNotesOptions = {},
): Promise<NotesStore> =>
  keepIn(repository, {
    between: changeBetween,
    nothing: NOTHING,
    first,
    begin: (library) => aged(library, now()),
  });
