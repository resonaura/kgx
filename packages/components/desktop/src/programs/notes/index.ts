/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { followNotes } from './follow.js';
export { NotesApp } from './app.js';
export { dataBytes, dataText, textData, type NotesHost, type OpenedFile } from './host.js';
export { openNotes, type NotesStore } from './library/store.js';
export {
  NotesFolderSync,
  parseMarkdownNoteFile,
  safeNoteFilename,
  serializeNoteMarkdownFile,
  type ParsedNoteFile,
} from './library/folder-sync.js';
export { NotesSyncBridge } from './library/sync-bridge.js';
export { EMPTY as EMPTY_NOTES, type Library } from './library/types.js';
export { notesMenus } from './menus.js';
export { NotesSession } from './session.js';
export { firstNotes } from './samples.js';
