/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// What the programs keep, without anything that draws: for the processes that save and search it.

export { openKeptNotes, type KeptNotesOptions } from './notes/library/kept.js';
export { readBlocks, readLibrary } from './notes/library/read.js';
export type { NotesStore } from './notes/library/store.js';
export {
  EMPTY,
  PREFERENCES,
  type Attachment,
  type Folder,
  type Library,
  type Note,
  type NotesChange,
  type NotesRepository,
  type Preferences,
  type Rule,
} from './notes/library/types.js';
export { titleOf } from './notes/library/view.js';
export { dataBytes, dataText } from './notes/host.js';
export { writeMarkdown, writePlain } from './notes/text/markdown.js';
export { newId, tableBlock, textBlock } from './notes/text/types.js';
export type { Block, Marks, Run } from './notes/text/types.js';
