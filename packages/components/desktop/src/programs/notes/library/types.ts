/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Block } from '../text/types.js';

export const SORTS = ['edited', 'created', 'title'] as const;
export type Sort = (typeof SORTS)[number];

export const RULES = ['recent', 'checklists', 'attachments', 'pinned', 'locked'] as const;
/** What a smart folder gathers. `tag:` and a name gathers the notes with that tag. */
export type Rule = (typeof RULES)[number] | `tag:${string}`;

export interface Folder {
  readonly id: string;
  readonly name: string;
  readonly rule?: Rule;
}

/** The text of a locked note, which only its password opens. */
export interface Sealed {
  readonly salt: string;
  readonly iv: string;
  readonly text: string;
}

export interface Note {
  readonly id: string;
  readonly folder: string;
  readonly created: number;
  readonly edited: number;
  readonly pinned: boolean;
  /** When it was deleted. */
  readonly deleted?: number;
  /** A locked note keeps only its title here. */
  readonly blocks: readonly Block[];
  readonly sealed?: Sealed;
}

/** A file in a note, as a data URL. */
export interface Attachment {
  readonly id: string;
  readonly name: string;
  readonly mime: string;
  readonly size: number;
  readonly data: string;
}

export interface Preferences {
  readonly sort: Sort;
  readonly grouped: boolean;
  /** The kind of the first line of a new note. */
  readonly first: 'title' | 'heading' | 'body';
  readonly sortChecked: boolean;
  /** The size of plain text, in points. */
  readonly size: number;
  /** Notes stay light in a dark desktop. */
  readonly lightPaper: boolean;
  readonly gallery: boolean;
  readonly sidebar: boolean;
  readonly counts: boolean;
  readonly maths: boolean;
}

export interface Library {
  readonly folders: readonly Folder[];
  readonly notes: readonly Note[];
  readonly files: Readonly<Record<string, Attachment>>;
  readonly preferences: Preferences;
}

/** What is another in a library since it was saved last. What is left out is as it was. */
export interface NotesChange {
  /** All folders in their order. */
  readonly folders?: readonly Folder[];
  readonly notes?: readonly Note[];
  readonly goneNotes?: readonly string[];
  readonly files?: readonly Attachment[];
  readonly goneFiles?: readonly string[];
  readonly preferences?: Preferences;
}

/** Where the notes of a person are kept. */
export interface NotesRepository {
  /** Null where nothing was kept yet. */
  readonly load: () => Promise<Library | null>;
  /** Saves all of the change or nothing of it. */
  readonly save: (change: NotesChange) => Promise<void>;
  /** Why nothing can be saved here, such as notes of a newer version. */
  readonly readOnly?: string;
  readonly close: () => Promise<void>;
}

export const FIRST_FOLDER = 'notes';
/** Places in the sidebar that are no folders. */
export const ALL = 'all';
export const TRASH = 'trash';

export const PREFERENCES: Preferences = {
  sort: 'edited',
  grouped: true,
  first: 'title',
  sortChecked: true,
  size: 14,
  lightPaper: false,
  gallery: false,
  sidebar: true,
  counts: true,
  maths: true,
};

export const EMPTY: Library = {
  folders: [{ id: FIRST_FOLDER, name: 'Notes' }],
  notes: [],
  files: {},
  preferences: PREFERENCES,
};
