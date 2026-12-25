/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId, textBlock, type Block } from '../text/types.js';
import {
  ALL,
  FIRST_FOLDER,
  TRASH,
  type Attachment,
  type Folder,
  type Library,
  type Note,
  type Rule,
} from './types.js';

const DAY = 86_400_000;
/** How long a deleted note can come back. */
export const KEPT = 30 * DAY;

const withNotes = (library: Library, change: (note: Note) => Note): Library => ({
  ...library,
  notes: library.notes.map(change),
});

export const changeNote = (library: Library, id: string, change: (note: Note) => Note): Library =>
  withNotes(library, (note) => (note.id === id ? change(note) : note));

/** The folder that a note made in this place belongs to. */
export function folderFor(library: Library, place: string): string {
  const folder = library.folders.find(({ id }) => id === place);
  return folder && !folder.rule ? folder.id : FIRST_FOLDER;
}

export function addNote(
  library: Library,
  place: string,
  now: number,
  blocks: readonly Block[] = [textBlock(library.preferences.first)],
): readonly [Library, string] {
  const id = newId();
  const folder = folderFor(library, place);
  const note: Note = { id, folder, created: now, edited: now, pinned: false, blocks };
  return [{ ...library, notes: [...library.notes, note] }, id];
}

export function duplicate(library: Library, id: string, now: number): readonly [Library, string] {
  const note = library.notes.find((entry) => entry.id === id);
  if (!note || note.sealed) return [library, id];
  const copy = newId();
  const blocks = note.blocks.map((block) => ({ ...block, id: newId() }));
  const next: Note = { ...note, id: copy, blocks, created: now, edited: now, pinned: false };
  return [{ ...library, notes: [...library.notes, next] }, copy];
}

export const write = (
  library: Library,
  id: string,
  blocks: readonly Block[],
  now: number,
): Library => changeNote(library, id, (note) => ({ ...note, blocks, edited: now }));

export const move = (library: Library, id: string, folder: string): Library =>
  library.folders.some((entry) => entry.id === folder && !entry.rule)
    ? changeNote(library, id, ({ deleted: _deleted, ...note }) => ({ ...note, folder }))
    : library;

export const pin = (library: Library, id: string): Library =>
  changeNote(library, id, (note) => ({ ...note, pinned: !note.pinned }));

/** Leaves out files that no note has any more. A locked note keeps the names of its own. */
function tidy(library: Library): Library {
  if (library.notes.some(({ sealed }) => sealed)) return library;
  const used = new Set(
    library.notes.flatMap(({ blocks }) =>
      blocks.flatMap((block) => (block.type === 'file' ? [block.file] : [])),
    ),
  );
  const files = Object.entries(library.files).filter(([id]) => used.has(id));
  return files.length === Object.keys(library.files).length
    ? library
    : { ...library, files: Object.fromEntries(files) };
}

/** Puts a note among the deleted ones; one that is there already goes for good. */
export function remove(library: Library, id: string, now: number): Library {
  const note = library.notes.find((entry) => entry.id === id);
  if (!note) return library;
  if (note.deleted !== undefined) {
    return tidy({ ...library, notes: library.notes.filter((entry) => entry !== note) });
  }
  return changeNote(library, id, (entry) => ({ ...entry, deleted: now, pinned: false }));
}

export function restore(library: Library, id: string): Library {
  return changeNote(library, id, ({ deleted: _deleted, ...note }) => ({
    ...note,
    folder: folderFor(library, note.folder),
  }));
}

export const emptyTrash = (library: Library): Library =>
  tidy({ ...library, notes: library.notes.filter(({ deleted }) => deleted === undefined) });

/** What a library is after some time: notes deleted long ago are gone. */
export function aged(library: Library, now: number): Library {
  const notes = library.notes.filter(
    ({ deleted }) => deleted === undefined || now - deleted < KEPT,
  );
  return notes.length === library.notes.length ? library : tidy({ ...library, notes });
}

/** A name that no other folder has. */
function freeName(library: Library, wanted: string, but?: string): string {
  const base = wanted.trim() || 'New Folder';
  const taken = new Set(library.folders.flatMap(({ id, name }) => (id === but ? [] : [name])));
  let name = base;
  for (let count = 2; taken.has(name); count += 1) name = `${base} ${count}`;
  return name;
}

export function addFolder(library: Library, name: string, rule?: Rule): readonly [Library, string] {
  const id = newId();
  const folder: Folder = { id, name: freeName(library, name), ...(rule ? { rule } : {}) };
  return [{ ...library, folders: [...library.folders, folder] }, id];
}

export const renameFolder = (library: Library, id: string, name: string): Library => ({
  ...library,
  folders: library.folders.map((folder) =>
    folder.id === id && name.trim() !== ''
      ? { ...folder, name: freeName(library, name, id) }
      : folder,
  ),
});

/** Deletes a folder. Its notes go among the deleted ones, from where they can come back. */
export function removeFolder(library: Library, id: string, now: number): Library {
  if ([FIRST_FOLDER, ALL, TRASH].includes(id)) return library;
  return {
    ...withNotes(library, (note) =>
      note.folder === id && note.deleted === undefined
        ? { ...note, deleted: now, pinned: false }
        : note,
    ),
    folders: library.folders.filter((folder) => folder.id !== id),
  };
}

export const addFile = (library: Library, file: Attachment): Library => ({
  ...library,
  files: { ...library.files, [file.id]: file },
});
