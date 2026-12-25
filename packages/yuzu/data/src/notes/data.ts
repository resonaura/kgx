/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  dataBytes,
  readLibrary,
  titleOf,
  writeMarkdown,
  writePlain,
  type Attachment,
  type Library,
  type Note,
  type NotesChange,
} from '@kgx/desktop/data';
import { asc, eq, inArray } from 'drizzle-orm';
import { openDatabase } from '../sqlite/database.js';
import { Files } from '../sqlite/files.js';
import { fromDocument, toDocument } from './form.js';
import { files, folders, MIGRATIONS, notes, preferences } from './schema.js';

export interface NotesDataOptions {
  readonly file: string;
  /** The one text that kept all notes before. It is read once and stays where it is. */
  readonly before?: string;
  readonly readOnly?: boolean;
}

export interface NotesHit {
  readonly id: string;
  readonly title: string;
  /** The words around what was found, or the first ones; none of a locked note. */
  readonly excerpt: string;
  readonly edited: number;
  readonly locked: boolean;
}

export interface NotesData {
  readonly readOnly?: string;
  readonly load: () => Library | null;
  readonly save: (change: NotesChange) => void;
  /** The best first. Deleted notes are not found, and of locked ones only the title is known. */
  readonly search: (query: string, most?: number) => readonly NotesHit[];
  readonly close: () => void;
}

type Row = typeof notes.$inferSelect;

const parsed = (text: string | null): unknown => (text === null ? undefined : JSON.parse(text));

/** Every word of the person as the beginning of one: `"mil"* "gar"*`. */
export function wordsOf(query: string): string {
  const words = query.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return words.map((word) => `"${word}"*`).join(' ');
}

/** The bytes are kept, so an address of them may come back in another spelling. */
const spelled = (library: Library): Library => ({
  ...library,
  files: Object.fromEntries(
    Object.values(library.files).map((file) => {
      const data = Buffer.from(dataBytes(file.data)).toString('base64');
      return [file.id, { ...file, data: `data:${file.mime};base64,${data}` }];
    }),
  ),
});

/** The notes of a person in SQLite. It waits for the disk, so a process with a window runs it aside. */
export function openNotesData({ file, before, readOnly = false }: NotesDataOptions): NotesData {
  const database = openDatabase({ file, migrations: MIGRATIONS, readOnly });
  const { query, raw } = database;
  const bytes = new Files(join(dirname(file), 'files'));

  const noteOf = (row: Row): Record<string, unknown> => ({
    id: row.id,
    folder: row.folder,
    created: row.created,
    edited: row.edited,
    pinned: row.pinned,
    ...(row.deleted === null ? {} : { deleted: row.deleted }),
    blocks: fromDocument(parsed(row.body)),
    ...(row.sealed === null ? {} : { sealed: parsed(row.sealed) }),
  });
  const load = (): Library | null => {
    const kept = query.select().from(folders).orderBy(asc(folders.place)).all();
    if (kept.length === 0) return null;
    const attached = query.select().from(files).all();
    // The reader of the program checks all of it, as it does with any text from outside.
    return readLibrary(
      JSON.stringify({
        folders: kept.map(({ id, name, rule }) => ({
          id,
          name,
          ...(rule === null ? {} : { rule }),
        })),
        notes: query.select().from(notes).orderBy(asc(notes.number)).all().map(noteOf),
        files: Object.fromEntries(
          attached.flatMap(({ id, name, mime, size, sha256 }) => {
            const data = bytes.get(sha256)?.toString('base64');
            return data === undefined
              ? []
              : [[id, { id, name, mime, size, data: `data:${mime};base64,${data}` }]];
          }),
        ),
        preferences: Object.fromEntries(
          query
            .select()
            .from(preferences)
            .all()
            .map(({ key, value }) => [key, parsed(value)]),
        ),
      }),
    );
  };

  const putNote = (note: Note, nameOf: (id: string) => string): void => {
    const { id, folder, created, edited, pinned, deleted, blocks, sealed } = note;
    const row = {
      folder,
      created,
      edited,
      pinned,
      deleted: deleted ?? null,
      title: titleOf(note),
      body: JSON.stringify(toDocument(blocks)),
      markdown: sealed ? null : writeMarkdown(blocks, nameOf),
      plain: sealed ? null : writePlain(blocks, nameOf),
      sealed: sealed ? JSON.stringify(sealed) : null,
    };
    query
      .insert(notes)
      .values({ id, ...row })
      .onConflictDoUpdate({ target: notes.id, set: row })
      .run();
  };
  const putFile = ({ id, name, mime, size }: Attachment, sha256: string): void => {
    const row = { name, mime, size, sha256 };
    query
      .insert(files)
      .values({ id, ...row })
      .onConflictDoUpdate({ target: files.id, set: row })
      .run();
  };

  const save = (change: NotesChange): void => {
    // The bytes are on the disk before a row names them.
    const written = (change.files ?? []).map(
      (one) => [one, bytes.put(dataBytes(one.data))] as const,
    );
    database.together(() => {
      if (change.folders) {
        query.delete(folders).run();
        for (const [place, { id, name, rule }] of change.folders.entries())
          query
            .insert(folders)
            .values({ id, name, rule: rule ?? null, place })
            .run();
      }
      for (const [one, sha256] of written) putFile(one, sha256);
      const nameOf = (id: string): string =>
        query.select({ name: files.name }).from(files).where(eq(files.id, id)).get()?.name ??
        'File';
      for (const note of change.notes ?? []) putNote(note, nameOf);
      if (change.goneNotes)
        query
          .delete(notes)
          .where(inArray(notes.id, [...change.goneNotes]))
          .run();
      if (change.goneFiles)
        query
          .delete(files)
          .where(inArray(files.id, [...change.goneFiles]))
          .run();
      for (const [key, value] of Object.entries(change.preferences ?? {})) {
        const text = JSON.stringify(value);
        query
          .insert(preferences)
          .values({ key, value: text })
          .onConflictDoUpdate({ target: preferences.key, set: { value: text } })
          .run();
      }
    });
  };

  /** Takes the notes of the version before, and keeps them only when they come back the same. */
  const takeOver = (path: string): void => {
    if (!existsSync(path)) return;
    const old = readLibrary(readFileSync(path, 'utf8'));
    if (!old) throw new Error(`The notes in ${path} cannot be read. They are left alone.`);
    save({ ...old, files: Object.values(old.files) });
    if (isDeepStrictEqual(load(), spelled(old))) return;
    database.together(() => {
      for (const table of [folders, notes, files, preferences]) query.delete(table).run();
    });
    throw new Error(`The notes in ${path} did not come over whole. They are left alone.`);
  };

  try {
    if (database.readOnly === undefined) {
      const empty = query.select().from(folders).limit(1).all().length === 0;
      if (empty && before !== undefined) takeOver(before);
      bytes.keep(
        new Set(
          query
            .select()
            .from(files)
            .all()
            .map(({ sha256 }) => sha256),
        ),
      );
    }
  } catch (error) {
    database.close();
    throw error;
  }

  const found = raw.prepare(`
    SELECT notes.id, notes.title, notes.edited, notes.sealed IS NOT NULL AS locked,
      coalesce(snippet(letters, 1, '', '', '…', 12), '') AS excerpt
    FROM letters JOIN notes ON notes.number = letters.rowid
    WHERE letters MATCH ? AND notes.deleted IS NULL
    ORDER BY bm25(letters, 8.0, 1.0), notes.edited DESC LIMIT ?`);
  return {
    ...(database.readOnly === undefined ? {} : { readOnly: database.readOnly }),
    load,
    save,
    search: (text, most = 20) => {
      const words = wordsOf(text);
      if (words === '') return [];
      return found.all(words, most).map((row) => ({
        id: String(row.id),
        title: String(row.title),
        excerpt: String(row.excerpt),
        edited: Number(row.edited),
        locked: row.locked === 1,
      }));
    },
    close: database.close,
  };
}
