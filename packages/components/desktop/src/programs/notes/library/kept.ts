/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../../core/value.js';
import { aged } from './change.js';
import type { NotesStore } from './store.js';
import { EMPTY, type Library, type NotesChange, type NotesRepository } from './types.js';

const WAIT = 400;

/** What is another in `after`. A library is never changed in place, so equal parts are the same. */
export function changeBetween(before: Library, after: Library): NotesChange | null {
  if (before === after) return null;
  const old = new Map(before.notes.map((note) => [note.id, note]));
  const notes = after.notes.filter((note) => old.get(note.id) !== note);
  const kept = new Set(after.notes.map(({ id }) => id));
  const goneNotes = before.notes.flatMap(({ id }) => (kept.has(id) ? [] : [id]));
  const files = Object.values(after.files).filter((file) => before.files[file.id] !== file);
  const goneFiles = Object.keys(before.files).filter((id) => !Object.hasOwn(after.files, id));
  const change: NotesChange = {
    ...(before.folders === after.folders ? {} : { folders: after.folders }),
    ...(notes.length > 0 ? { notes } : {}),
    ...(goneNotes.length > 0 ? { goneNotes } : {}),
    ...(files.length > 0 ? { files } : {}),
    ...(goneFiles.length > 0 ? { goneFiles } : {}),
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

/** The library over a repository, which gets only what is another, a moment after each change. */
export async function openKeptNotes(
  repository: NotesRepository,
  { first = () => EMPTY, now = Date.now }: KeptNotesOptions = {},
): Promise<NotesStore> {
  const { readOnly } = repository;
  const problem = createValue<string | null>(readOnly ?? null);
  const loaded = await repository.load();
  let saved = loaded ?? NOTHING;
  const value = createValue(aged(loaded ?? first(), now()));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = Promise.resolve();
  const save = async (): Promise<void> => {
    const next = value.state();
    const change = changeBetween(saved, next);
    if (!change || readOnly !== undefined) return;
    try {
      await repository.save(change);
      saved = next;
      problem.set(() => null);
    } catch (error) {
      // It waits for the next change, or for the end, and is tried again with it.
      const reason = error instanceof Error ? error.message : String(error);
      problem.set(() => `The last changes are not saved: ${reason}`);
    }
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    // One after the other: a change is counted from what the one before has saved.
    last = last.then(save);
    return last;
  };
  value.subscribe(() => {
    timer ??= setTimeout(() => void flush(), WAIT);
  });
  if (value.state() !== saved) await flush();
  return {
    ...value,
    flush,
    problem,
    close: async () => {
      await flush();
      await repository.close();
    },
  };
}
