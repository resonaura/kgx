/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { pageApple } from './guests/apple.js';
import type { DesktopShell } from '../core/shell.js';
import type { FileDialogFilter, FileDialogsPort } from '../core/dialogs.js';
import type { CalendarHost } from '../programs/calendar/index.js';
import { EDITOR_ACCEPT, type EditorDisk, type EditorHost } from '../programs/editor/index.js';
import type { FontsHost } from '../programs/fonts/index.js';
import type { WallpaperHostPort } from '../programs/host.js';
import { mimeOf, type MediaBridge } from '../programs/media/types.js';
import { dataBytes, type NotesHost, type OpenedFile } from '../programs/notes/index.js';
import type { PrintDesk } from '../programs/print/index.js';
import { createPageHost, decodeWallpaperBytes, openLinkFrom } from './page.js';

/** Raw byte read/write access over the simulator's VFS (or in-memory mock disk). */
export interface VfsBytes {
  readonly read: (path: string) => Promise<Uint8Array>;
  readonly write: (path: string, bytes: Uint8Array) => Promise<void>;
}

const DECODER = new TextDecoder();
const ENCODER = new TextEncoder();

const ALL_FILES: FileDialogFilter = { name: 'All Files' };

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1) || path;
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/** The folder of the disk that has this name, or the home folder. */
export function folderFor(dialogs: FileDialogsPort, fallbackName: string): string {
  const known = dialogs.places?.flatMap(({ items }) => items) ?? [];
  const lower = fallbackName.toLowerCase();
  const hit = known.find(
    ({ id, label }) =>
      label.toLowerCase() === lower ||
      id.toLowerCase().endsWith(`/${lower}`) ||
      id.toLowerCase() === lower,
  );
  return hit?.id ?? dialogs.home;
}

/** Notes host backed by the unified YuzuOS macOS File Picker and VFS. */
export function createVfsNotesHost(
  dialogs: FileDialogsPort,
  io: VfsBytes,
  desk?: PrintDesk,
): NotesHost {
  const base = createPageHost();
  const apple = pageApple();
  return {
    ...base,
    ...(apple ? { apple } : {}),
    ...(desk ? { print: desk.askHtml } : {}),
    open: async (what) => {
      const filters: readonly FileDialogFilter[] =
        what === 'text'
          ? [{ name: 'Markdown & Text', extensions: ['md', 'markdown', 'txt'] }, ALL_FILES]
          : [ALL_FILES];
      const paths = await dialogs.openPaths({
        multiple: true,
        prompt: 'Open',
        folder: folderFor(dialogs, 'Documents'),
        filters,
        hostAccept: what === 'text' ? '.md,.markdown,.txt,text/markdown,text/plain' : '',
      });
      if (!paths || paths.length === 0) return [];
      const out: OpenedFile[] = [];
      for (const path of paths) {
        try {
          const bytes = await io.read(path);
          const name = baseName(path);
          const mime = mimeOf(name);
          out.push({ name, size: bytes.byteLength, mime, data: bytesToDataUrl(bytes, mime) });
        } catch {
          // Skip unreadable entries gracefully.
        }
      }
      return out;
    },
    save: async (name, data) => {
      const target = await dialogs.savePath({
        defaultName: name,
        folder: folderFor(dialogs, 'Documents'),
        prompt: 'Save',
      });
      if (!target) return;
      await io.write(target, dataBytes(data));
    },
  };
}

const EDITOR_EXTS = EDITOR_ACCEPT.split(',')
  .map((s) => s.trim().replace(/^\./, ''))
  .filter((s) => s.length > 0 && !s.includes('/'));

/** Editor host backed by the unified YuzuOS macOS File Picker (`systemDialogs: true`) and VFS. */
export function createVfsEditorHost(
  dialogs: FileDialogsPort,
  io: VfsBytes,
  disk?: EditorDisk,
  desk?: PrintDesk,
): EditorHost {
  const base = createPageHost();
  return {
    open: async () => {
      const paths = await dialogs.openPaths({
        multiple: true,
        prompt: 'Open',
        folder: folderFor(dialogs, 'Documents'),
        filters: [
          { name: 'Documents & Code', extensions: EDITOR_EXTS },
          { name: 'Markdown & Text', extensions: ['md', 'markdown', 'txt', 'rtf'] },
          ALL_FILES,
        ],
        hostAccept: EDITOR_ACCEPT,
      });
      if (!paths || paths.length === 0) return [];
      return Promise.all(
        paths.map(async (path) => {
          const name = baseName(path);
          return { name, path, mime: mimeOf(name), bytes: await io.read(path) };
        }),
      );
    },
    save: async (name, bytes) => {
      const target = await dialogs.savePath({
        defaultName: name,
        folder: folderFor(dialogs, 'Documents'),
        prompt: 'Save',
      });
      if (!target) return null;
      await io.write(target, bytes);
      return { path: target };
    },
    copy: base.copy,
    openLink: base.openLink,
    print: desk?.askHtml ?? base.print,
    ...(disk ? { disk } : {}),
    systemDialogs: true,
  };
}

/** Calendar `.ics` import/export backed by the unified YuzuOS macOS File Picker and VFS. */
export function createVfsCalendarHost(
  dialogs: FileDialogsPort,
  io: VfsBytes,
  shell: () => DesktopShell | null = () => null,
): CalendarHost {
  return {
    open: async () => {
      const paths = await dialogs.openPaths({
        multiple: true,
        prompt: 'Import',
        folder: folderFor(dialogs, 'Documents'),
        filters: [{ name: 'Calendar Files (.ics)', extensions: ['ics'] }, ALL_FILES],
        hostAccept: '.ics,text/calendar',
      });
      if (!paths || paths.length === 0) return [];
      return Promise.all(
        paths.map(async (path) => ({
          name: baseName(path),
          text: DECODER.decode(await io.read(path)),
        })),
      );
    },
    save: async (name, text) => {
      const target = await dialogs.savePath({
        defaultName: name,
        folder: folderFor(dialogs, 'Documents'),
        prompt: 'Export',
      });
      if (!target) return;
      await io.write(target, ENCODER.encode(text));
    },
    openLink: openLinkFrom(shell),
  };
}

/** Viewer & Photos import/export backed by the unified YuzuOS macOS File Picker and VFS. */
export function createVfsMediaIO(
  dialogs: FileDialogsPort,
  io: VfsBytes,
  desk?: PrintDesk,
): Pick<MediaBridge, 'importLocal' | 'exportLocal' | 'print'> {
  return {
    ...(desk ? { print: desk.ask } : {}),
    importLocal: async () => {
      const paths = await dialogs.openPaths({
        multiple: true,
        prompt: 'Open',
        folder: folderFor(dialogs, 'Pictures'),
        filters: [
          {
            name: 'Media & Documents',
            extensions: [
              'png',
              'jpg',
              'jpeg',
              'webp',
              'gif',
              'svg',
              'mp4',
              'webm',
              'pdf',
              'txt',
              'md',
            ],
          },
          ALL_FILES,
        ],
        hostAccept: 'image/*,video/*,.pdf,.txt,.md,.json',
      });
      if (!paths || paths.length === 0) return [];
      return Promise.all(
        paths.map(async (path) => ({ name: baseName(path), bytes: await io.read(path) })),
      );
    },
    exportLocal: async (name, bytes) => {
      const target = await dialogs.savePath({
        defaultName: name,
        folder: folderFor(dialogs, 'Pictures'),
        prompt: 'Export',
      });
      if (!target) return;
      await io.write(target, bytes);
    },
  };
}

/** Fonts app file picker backed by the unified YuzuOS macOS File Picker and VFS. */
export function createVfsFontPicker(
  dialogs: FileDialogsPort,
  io: VfsBytes,
): NonNullable<FontsHost['pickFiles']> {
  return async (opts) => {
    const emoji = opts?.emoji === true;
    const paths = await dialogs.openPaths({
      multiple: !emoji,
      prompt: emoji ? 'Use Emoji Font' : 'Install',
      folder: folderFor(dialogs, 'Downloads'),
      filters: [
        {
          name: 'Fonts (.ttf, .otf, .ttc, .woff2)',
          extensions: ['ttf', 'otf', 'ttc', 'woff2', 'woff'],
        },
        ALL_FILES,
      ],
      hostAccept: '.ttf,.otf,.ttc,.woff2,.woff,font/ttf,font/otf,font/woff2,font/collection',
    });
    if (!paths || paths.length === 0) return [];
    return Promise.all(
      paths.map(async (path) => ({
        name: baseName(path),
        bytes: await io.read(path),
        asEmoji: emoji,
      })),
    );
  };
}

/** Wallpaper Manager photo & folder pickers backed by the unified YuzuOS macOS File Picker and VFS. */
export function createVfsWallpaperHost(
  dialogs: FileDialogsPort,
  io: VfsBytes,
  options?: { readonly searchPaths?: readonly string[] },
): WallpaperHostPort {
  return {
    searchPaths: options?.searchPaths ?? [
      '~/.local/share/yuzuos/wallpapers',
      '~/Pictures/Wallpapers',
      '/usr/share/yuzuos/wallpapers',
    ],
    pickPhotos: async () => {
      const paths = await dialogs.openPaths({
        multiple: true,
        prompt: 'Choose',
        folder: folderFor(dialogs, 'Pictures'),
        filters: [
          { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'] },
          ALL_FILES,
        ],
        hostAccept: 'image/png,image/jpeg,image/webp,image/avif,image/*',
      });
      if (!paths || paths.length === 0) return [];
      return Promise.all(
        paths.map(async (path) => decodeWallpaperBytes(baseName(path), await io.read(path), path)),
      );
    },
    pickFolder: async () => {
      const picked = await dialogs.openPaths({
        directories: true,
        prompt: 'Choose Folder',
        folder: folderFor(dialogs, 'Pictures'),
      });
      return picked?.[0] ?? null;
    },
  };
}

/**
 * Simulator-only bridge invoked ONLY when the user explicitly clicks "From Computer…"
 * inside the unified macOS File Picker: copies external files into the current VFS folder.
 */
export function createBrowserHostImporter(
  io: VfsBytes,
): (directoryId: string, accept?: string) => Promise<readonly string[]> {
  return (directoryId, accept) => {
    if (typeof document === 'undefined') return Promise.resolve([]);
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      if (accept) input.accept = accept;
      input.addEventListener('cancel', () => resolve([]));
      input.addEventListener('change', () => {
        const files = [...(input.files ?? [])];
        const base = directoryId.replace(/\/+$/, '');
        void Promise.all(
          files.map(async (file) => {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const dest = base === '' ? `/${file.name}` : `${base}/${file.name}`;
            await io.write(dest, bytes);
            return dest;
          }),
        ).then(resolve, () => resolve([]));
      });
      input.click();
    });
  };
}
