/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { constants } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { openDatabase } from '@kgx/yuzu-data';
import { excerptAt, isText } from '../files/text.js';
import type { FoundFile } from '../host.js';
import { wordsIn } from '../words.js';

export interface IndexOptions {
  readonly file: string;
  /** Folders whose files are found, with all below them. */
  readonly roots: readonly string[];
  /** Folders of these are never looked into: paths, or names that a folder may have anywhere. */
  readonly without?: readonly string[];
}

export interface IndexCount {
  readonly files: number;
  readonly changed: number;
}

export interface FileIndex {
  /** Looks for what changed since the last time. */
  readonly refresh: () => Promise<IndexCount>;
  /** Each of `queries` is another reading of what was typed. Names come before texts. */
  readonly search: (queries: readonly string[], most: number) => readonly FoundFile[];
  readonly close: () => void;
}

/** What is made by programs, and not by the person. */
const NEVER = ['node_modules', '__pycache__', 'lost+found'];
const LARGEST_TEXT = 1_048_576;
/** Of one text only so many letters can be found. */
const MOST_LETTERS = 200_000;
const MOST_FILES = 300_000;
const TOGETHER = 200;

const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE files (
    number INTEGER PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    folder TEXT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    size INTEGER NOT NULL,
    modified REAL NOT NULL,
    text TEXT
  ) STRICT;
  CREATE INDEX files_folder ON files (folder);
  CREATE VIRTUAL TABLE words USING fts5(
    name, text, content='files', content_rowid='number', tokenize="unicode61 remove_diacritics 2"
  );
  CREATE TRIGGER files_added AFTER INSERT ON files BEGIN
    INSERT INTO words(rowid, name, text) VALUES (new.number, new.name, new.text);
  END;
  CREATE TRIGGER files_removed AFTER DELETE ON files BEGIN
    INSERT INTO words(words, rowid, name, text) VALUES ('delete', old.number, old.name, old.text);
  END;
  `,
];

interface Entry {
  readonly path: string;
  readonly folder: string;
  readonly name: string;
  readonly kind: 'folder' | 'file';
  readonly size: number;
  readonly modified: number;
}

/** The text of a file; null where it is something else that only has the name of a text. */
async function textAt(path: string): Promise<string | null> {
  const file = await open(path, 'r');
  try {
    const bytes = await file.readFile();
    if (bytes.includes(0)) return null;
    return bytes.toString('utf8').slice(0, MOST_LETTERS);
  } finally {
    await file.close();
  }
}

/** Every word as the beginning of one. Quoted, so that no sign of them means anything. */
const matchOf = (query: string): string =>
  (query.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [])
    .map((word) => `"${word}"*`)
    .join(' ');

/** The standard CACHEDIR.TAG header, also written by Cargo. A filename alone is not enough. */
const CACHE_SIGNATURE = Buffer.from('Signature: 8a477f597d28d172789f06886806bc55');
async function cacheTag(folder: string): Promise<boolean> {
  const tag = await open(
    join(folder, 'CACHEDIR.TAG'),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const header = Buffer.alloc(CACHE_SIGNATURE.length);
    const { bytesRead } = await tag.read(header, 0, header.length, 0);
    return bytesRead === header.length && header.equals(CACHE_SIGNATURE);
  } finally {
    await tag.close();
  }
}

/** The files of a person in SQLite: their names, and the words of those that are texts. */
export function openIndex({ file, roots, without = [] }: IndexOptions): FileIndex {
  const { raw, together, close } = openDatabase({ file, migrations: MIGRATIONS });
  const names = new Set([...NEVER, ...without.filter((one) => !one.startsWith('/'))]);
  const paths = new Set(without.filter((one) => one.startsWith('/')));
  const inside = raw.prepare('SELECT path, kind, size, modified FROM files WHERE folder = ?');
  const add = raw.prepare(
    'INSERT INTO files (path, folder, name, kind, size, modified, text) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const drop = raw.prepare('DELETE FROM files WHERE path = ?');
  // `0` is the sign after `/`, so this is all that lies below.
  const dropBelow = raw.prepare('DELETE FROM files WHERE path > ? AND path < ?');
  const everyFolder = raw.prepare('SELECT DISTINCT folder FROM files');
  const columns = 'files.path, files.name, files.kind, files.size, files.modified';
  const byWords = raw.prepare(
    `SELECT ${columns} FROM words JOIN files ON files.number = words.rowid
     WHERE words MATCH ? ORDER BY bm25(words), files.modified DESC LIMIT ?`,
  );
  const byText = raw.prepare(
    `SELECT ${columns}, files.text FROM words JOIN files ON files.number = words.rowid
     WHERE words MATCH ? ORDER BY bm25(words), files.modified DESC LIMIT ?`,
  );
  const byPart = raw.prepare(
    `SELECT ${columns} FROM files WHERE name LIKE ? ESCAPE '\\' ORDER BY modified DESC LIMIT ?`,
  );

  const forget = (path: string): void => {
    dropBelow.run(`${path}/`, `${path}0`);
    drop.run(path);
  };
  const read = async (folder: string): Promise<readonly Entry[] | null> => {
    let found;
    try {
      found = await readdir(folder, { withFileTypes: true });
    } catch {
      // It is gone, or it is not for this person: either way nothing in it can be opened.
      return null;
    }
    if (
      found.some((item) => item.name === 'CACHEDIR.TAG' && item.isFile()) &&
      (await cacheTag(folder).catch(() => false))
    )
      return [];
    const entries: Entry[] = [];
    for (const one of found) {
      const { name } = one;
      const path = join(folder, name);
      const isFolder = one.isDirectory();
      if (name.startsWith('.') || (!isFolder && !one.isFile())) continue;
      if (isFolder && (names.has(name) || paths.has(path))) continue;
      // Dirent already identifies a folder. We track changes to its contents individually.
      if (isFolder) entries.push({ path, folder, name, kind: 'folder', size: 0, modified: 0 });
      else {
        const state = await lstat(path).catch(() => null);
        if (state?.isFile())
          entries.push({
            path,
            folder,
            name,
            kind: 'file',
            size: state.size,
            modified: state.mtimeMs,
          });
      }
    }
    return entries;
  };

  /** It was closed while it looked. */
  let ended = false;
  const look = async (): Promise<IndexCount> => {
    let files = 0;
    let changed = 0;
    const walked = new Set<string>();
    const folders = roots.filter((root) => !paths.has(root));
    let waiting: { readonly entry: Entry; readonly text: string | null }[] = [];
    const write = (): void => {
      if (waiting.length === 0) return;
      together(() => {
        for (const { entry, text } of waiting) {
          const { path, folder, name, kind, size, modified } = entry;
          drop.run(path);
          add.run(path, folder, name, kind, size, modified, text);
        }
      });
      waiting = [];
    };
    for (let at = 0; at < folders.length; at += 1) {
      const folder = folders[at] ?? '';
      const entries = await read(folder);
      if (ended) return { files, changed };
      if (entries === null) continue;
      walked.add(folder);
      const known = new Map(inside.all(folder).map((row) => [String(row.path), row]));
      for (const entry of entries) {
        if (entry.kind === 'folder') folders.push(entry.path);
        else files += 1;
        const row = known.get(entry.path);
        known.delete(entry.path);
        const same =
          row?.kind === entry.kind && row.size === entry.size && row.modified === entry.modified;
        if (same) continue;
        const { path, name, kind, size } = entry;
        const wanted = kind === 'file' && size <= LARGEST_TEXT && isText(name);
        // One that cannot be read is still found by its name.
        const text = wanted ? await textAt(path).catch(() => null) : null;
        if (ended) return { files, changed };
        changed += 1;
        waiting.push({ entry, text });
        if (waiting.length >= TOGETHER) write();
      }
      if (known.size > 0) {
        changed += known.size;
        together(() => known.forEach((_, path) => forget(path)));
      }
      if (files > MOST_FILES) break;
    }
    write();
    if (files <= MOST_FILES) {
      // Folders that are left out from now on, and those of a disk that is gone.
      const gone = everyFolder.all().flatMap(({ folder }) => {
        const path = String(folder);
        return walked.has(path) ? [] : [path];
      });
      together(() => gone.forEach((path) => dropBelow.run(`${path}/`, `${path}0`)));
    }
    return { files, changed };
  };

  let looking: Promise<IndexCount> | undefined;
  return {
    refresh: () => {
      looking ??= look().finally(() => {
        looking = undefined;
      });
      return looking;
    },
    search: (queries, most) => {
      const found = new Map<string, FoundFile>();
      const take = (row: Readonly<Record<string, unknown>>, excerpt?: string): void => {
        const path = String(row.path);
        if (found.size >= most || found.has(path)) return;
        found.set(path, {
          path,
          name: String(row.name),
          kind: row.kind === 'folder' ? 'folder' : 'file',
          ...(row.kind === 'folder'
            ? {}
            : { size: Number(row.size), modified: Number(row.modified) }),
          ...(excerpt === undefined ? {} : { excerpt }),
        });
      };
      for (const query of queries) {
        const words = matchOf(query);
        if (words !== '') for (const row of byWords.all(`name : (${words})`, most)) take(row);
        const part = query.trim().replaceAll(/[\\%_]/g, String.raw`\$&`);
        if (part.length > 1) for (const row of byPart.all(`%${part}%`, most)) take(row);
      }
      for (const query of queries) {
        const words = matchOf(query);
        if (words === '' || found.size >= most) continue;
        for (const row of byText.all(`text : (${words})`, most))
          take(row, excerptAt(String(row.text ?? ''), wordsIn(query)));
      }
      return [...found.values()];
    },
    close: () => {
      ended = true;
      close();
    },
  };
}
