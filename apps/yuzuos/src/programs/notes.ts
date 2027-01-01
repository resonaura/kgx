/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { constants } from 'node:fs';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { AppHost } from '@kgx/app';
import { EMPTY, lost, openKeptNotes, type NotesStore } from '@kgx/desktop/data';
import { dataBytes, type EditorDisk, type NotesHost, type OpenedFile } from '@kgx/desktop/programs';
import { connectNotes } from '@kgx/yuzu-data/client';
import { openersOf, openLink, type Openers } from '../services/links.js';

export interface NotesHostOptions {
  /** The dialogs and the clipboard of the window. */
  readonly host: Partial<Openers> & {
    readonly dialogs: Pick<AppHost['dialogs'], 'openPaths'>;
    readonly clipboard: Pick<AppHost['clipboard'], 'readText' | 'writeText'>;
  };
  /** Where files go that a person takes out of a note. */
  readonly folder: string;
  readonly report: (message: string) => void;
  readonly disk?: EditorDisk;
  readonly notesFolder?: string;
  readonly openInEditor?: (path: string) => void;
  readonly openFile?: (name: string, data: string) => Promise<void>;
}

const MIMES: Readonly<Record<string, string>> = {
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
  '.webp': 'image/webp',
};
const TEXTS = new Set(['.md', '.markdown', '.txt']);

export async function openFile(path: string): Promise<OpenedFile> {
  const bytes = await readFile(path);
  const mime = MIMES[extname(path).toLowerCase()] ?? 'application/octet-stream';
  return {
    name: basename(path),
    mime,
    size: bytes.length,
    data: `data:${mime};base64,${bytes.toString('base64')}`,
  };
}

const isThere = (path: string): Promise<boolean> =>
  access(path, constants.F_OK).then(
    () => true,
    () => false,
  );

/** A place in the folder that no file has yet. The name comes from a note, so it is only a name. */
export async function freePath(folder: string, name: string): Promise<string> {
  const safe = basename(name.replaceAll(/[/\\\0]/g, '-')).replace(/^\.+/, '') || 'Note';
  const end = extname(safe);
  const stem = safe.slice(0, safe.length - end.length);
  for (let count = 1; ; count += 1) {
    const path = join(folder, count === 1 ? safe : `${stem} ${count}${end}`);
    if (!(await isThere(path))) return path;
  }
}

/** Files, the clipboard and links of the computer for Notes. */
export function createNotesHost({
  host,
  folder,
  report,
  disk,
  notesFolder,
  openInEditor,
  openFile: openAttachment,
}: NotesHostOptions): NotesHost {
  return {
    open: async (what) => {
      const paths = await host.dialogs.openPaths({ files: true, multiple: true, prompt: 'Add' });
      const wanted = (paths ?? []).filter(
        (path) => what === 'any' || TEXTS.has(extname(path).toLowerCase()),
      );
      return Promise.all(wanted.map(openFile));
    },
    save: async (name, data) => {
      await mkdir(folder, { recursive: true });
      // `wx`: a file that came in the meantime stays as it is.
      await writeFile(await freePath(folder, name), dataBytes(data), { flag: 'wx' });
    },
    copy: (text) => {
      host.clipboard
        .writeText(text)
        .catch((error: unknown) => report(`The clipboard: ${String(error)}`));
    },
    paste: () => host.clipboard.readText(),
    openLink: (url) => openLink(url, report, openersOf(host)),
    ...(disk ? { disk } : {}),
    ...(notesFolder ? { notesFolder } : {}),
    ...(openInEditor ? { openInEditor } : {}),
    ...(openAttachment ? { openFile: openAttachment } : {}),
  };
}

/** The notes in the folder of data. Where they do not open, the program says why and keeps nothing. */
export async function openNotesOf(
  folder: string,
  report: (message: string) => void,
): Promise<NotesStore> {
  try {
    const repository = await connectNotes({
      file: join(folder, 'notes/notes.db'),
      before: join(folder, 'notes.json'),
    });
    return await openKeptNotes(repository);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    report(`The notes do not open: ${reason}`);
    return openKeptNotes(lost(EMPTY, `${reason} New notes are not kept.`));
  }
}
