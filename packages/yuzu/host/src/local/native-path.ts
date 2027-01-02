/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { access, lstat, readdir, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { freeName, join, nameOf, split } from '../disk/path.js';
import type { FsEntry } from '../port/fs.js';

const WINDOWS_DRIVE_POSIX = /^\/([A-Za-z]:)(\/.*)?$/;
const WINDOWS_DRIVE_NATIVE = /^([A-Za-z]:)([\\/].*)?$/;

/**
 * Normalizes a host OS path (POSIX or Windows `C:\...`) into YuzuOS's canonical POSIX path
 * starting with `/` (e.g. `C:\Users\Alice` → `/C:/Users/Alice`).
 */
export function toPosixPath(
  hostPath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (platform === 'win32' || WINDOWS_DRIVE_NATIVE.test(hostPath)) {
    const clean = hostPath.replaceAll('\\', '/');
    const match = WINDOWS_DRIVE_NATIVE.exec(clean);
    if (match) {
      const drive = match[1]!.toUpperCase();
      const rest = match[2] ?? '';
      return `/${[drive, ...split(`/${rest}`)].join('/')}`;
    }
    return `/${split(clean).join('/')}`;
  }
  return `/${split(hostPath).join('/')}`;
}

/**
 * Translates a canonical YuzuOS POSIX path back to a native OS path accepted by `node:fs`
 * (e.g. `/C:/Users/Alice` → `C:\Users\Alice` on Windows; unchanged on macOS and Linux).
 */
export function toHostPath(
  posixPath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const canonical = `/${split(posixPath).join('/')}`;
  if (platform !== 'win32') return canonical;
  const match = WINDOWS_DRIVE_POSIX.exec(canonical);
  if (!match) return canonical.replaceAll('/', '\\');
  const drive = match[1]!.toUpperCase();
  const rest = match[2];
  if (!rest || rest === '/') return `${drive}\\`;
  return `${drive}${rest.replaceAll('/', '\\')}`;
}

/** Returns `true` when `posixPath` is the virtual root listing drive letters on Windows. */
export const isWindowsVirtualRoot = (
  posixPath: string,
  platform: NodeJS.Platform = process.platform,
): boolean => platform === 'win32' && `/${split(posixPath).join('/')}` === '/';

/** Normalizes user-provided `FsPlaces` overrides into canonical POSIX paths. */
export function normalizePlaces(places?: Partial<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!places) return out;
  for (const [k, v] of Object.entries(places)) {
    if (typeof v === 'string') out[k] = toPosixPath(v);
  }
  return out;
}

/** Synthetic read-only `/` entry returned on Windows so callers can browse drive roots. */
export function windowsRootEntry(): FsEntry {
  const now = Date.now();
  return {
    path: '/',
    name: '/',
    kind: 'folder',
    created: now,
    modified: now,
    tags: [],
    protected: true,
  };
}

/** Reads an `FsEntry` for a canonical POSIX path using native OS path mapping. */
export async function readHostEntry(
  path: string,
  tags: ReadonlyMap<string, readonly string[]>,
  isProtected: boolean,
): Promise<FsEntry> {
  const hostPath = toHostPath(path);
  const own = await lstat(hostPath);
  const about = own.isSymbolicLink() ? await stat(hostPath).catch(() => own) : own;
  const folder = about.isDirectory();
  return {
    path,
    name: nameOf(path),
    kind: folder ? 'folder' : 'file',
    created: about.birthtimeMs || about.ctimeMs,
    modified: about.mtimeMs,
    tags: tags.get(path) ?? [],
    protected: isProtected,
    ...(folder ? {} : { size: about.size }),
    ...(own.isSymbolicLink() ? { link: true } : {}),
  };
}

/** Finds a free entry path inside `folder` without colliding with existing names. */
export async function freeInFolder(folder: string, name: string): Promise<string> {
  const names = new Set(await readdir(toHostPath(folder)));
  return join(
    folder,
    freeName(name, (one) => names.has(one)),
  );
}

/** Probes mounted Windows drive letters (`A:`..`Z:`) and returns their canonical POSIX paths. */
export async function listWindowsDrives(): Promise<readonly string[]> {
  const letters = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
  const found = await Promise.all(
    letters.map(async (letter) => {
      try {
        await access(`${letter}:\\`, constants.F_OK);
        return `/${letter}:`;
      } catch {
        return null;
      }
    }),
  );
  return found.filter((drive): drive is string => drive !== null);
}
