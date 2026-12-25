/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { DiskEntry, EditorDisk, EditorHost, OpenedDocumentFile } from '@kgx/desktop/programs';
import { freePath, type NotesWindow } from './notes.js';

export interface EditorHostOptions {
  readonly window: () => NotesWindow | null;
  readonly home: string;
  /** Default directory for saving untitled documents. */
  readonly folder: string;
  readonly report: (message: string) => void;
}

const MIMES: Readonly<Record<string, string>> = {
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.rtf': 'application/rtf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.json': 'application/json',
  '.ts': 'text/typescript',
  '.tsx': 'text/typescript',
  '.js': 'text/javascript',
  '.py': 'text/x-python',
  '.rs': 'text/x-rust',
};

const SAFE_LINKS = new Set(['http:', 'https:', 'mailto:']);

async function openLocalFile(path: string): Promise<OpenedDocumentFile> {
  const buf = await readFile(path);
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const mime = MIMES[extname(path).toLowerCase()] ?? 'application/octet-stream';
  return { name: basename(path), path, mime, bytes };
}

function createLocalDisk(home: string): EditorDisk {
  return {
    places: [
      { id: 'documents', label: 'Documents', path: join(home, 'Documents'), icon: 'file' },
      { id: 'desktop', label: 'Desktop', path: join(home, 'Desktop'), icon: 'monitor' },
      { id: 'downloads', label: 'Downloads', path: join(home, 'Downloads'), icon: 'download' },
      { id: 'home', label: 'Home', path: home, icon: 'home' },
    ],
    list: async (folder) => {
      const names = await readdir(folder);
      const shown = names.filter((n) => !n.startsWith('.')).toSorted();
      const entries = await Promise.all(
        shown.map(async (name): Promise<DiskEntry | null> => {
          const full = join(folder, name);
          try {
            const info = await stat(full);
            return {
              path: full,
              name,
              kind: info.isDirectory() ? 'folder' : 'file',
              size: info.size,
              modified: info.mtimeMs,
            };
          } catch {
            return null;
          }
        }),
      );
      return entries.filter((item): item is DiskEntry => item !== null);
    },
    read: async (path) => {
      const buf = await readFile(path);
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    },
    write: async (path, data) => {
      await writeFile(path, data);
    },
  };
}

/** Native Linux host adapter for YuzuOS Editor. */
export function createEditorHost({ window, home, folder, report }: EditorHostOptions): EditorHost {
  return {
    open: async () => {
      const paths = await window()?.promptForPaths({ files: true, multiple: true, prompt: 'Open' });
      return Promise.all((paths ?? []).map(openLocalFile));
    },
    save: async (name, bytes) => {
      await mkdir(folder, { recursive: true });
      await writeFile(await freePath(folder, name), bytes, { flag: 'wx' });
    },
    copy: (text) => window()?.writeToClipboard(text),
    paste: () => window()?.readFromClipboard() ?? null,
    openLink: (url) => {
      if (!URL.canParse(url) || !SAFE_LINKS.has(new URL(url).protocol)) {
        report(`Refused unsafe link: ${url}`);
        return;
      }
      const child = spawn('xdg-open', [url], { stdio: 'ignore', detached: true });
      child.once('error', (error) => report(`The link does not open: ${String(error)}`));
      child.unref();
    },
    disk: createLocalDisk(home),
  };
}
