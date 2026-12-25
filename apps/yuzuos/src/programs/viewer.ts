/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mediaKindOf, type MediaBridge, type MediaEntry } from '@kgx/desktop/programs';

/** Node filesystem MediaBridge for YuzuOS Files Quick View and Viewer on Linux/macOS desktops. */
export function createNodeMediaBridge(home: string): MediaBridge {
  return {
    read: async (path) => new Uint8Array(await readFile(path)),
    write: async (path, bytes) => {
      await writeFile(path, bytes);
    },
    folders: () => [
      { id: join(home, 'Pictures'), label: 'Pictures', icon: 'image' },
      { id: join(home, 'Videos'), label: 'Videos', icon: 'film' },
      { id: join(home, 'Documents'), label: 'Documents', icon: 'file' },
      { id: join(home, 'Downloads'), label: 'Downloads', icon: 'download' },
    ],
    list: async (folder = join(home, 'Pictures')) => {
      try {
        const names = await readdir(folder);
        const out: MediaEntry[] = [];
        for (const name of names) {
          if (name.startsWith('.')) continue;
          const full = join(folder, name);
          try {
            const info = await stat(full);
            if (!info.isFile()) continue;
            out.push({
              id: full,
              name,
              kind: mediaKindOf(name),
              size: info.size,
              modified: info.mtimeMs,
              folder,
            });
          } catch {
            // Skip unreadable entries
          }
        }
        return out.toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      } catch {
        return [];
      }
    },
    openInViewer: (path) => {
      const child = spawn('yuzuos-program', ['viewer', path], { stdio: 'ignore', detached: true });
      child.once('error', () => undefined);
      child.unref();
    },
    exportLocal: async (name, bytes) => {
      await writeFile(join(home, 'Downloads', name), bytes);
    },
  };
}
