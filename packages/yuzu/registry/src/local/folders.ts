/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';

export type Env = Readonly<Record<string, string | undefined>>;

export const homeOf = (env: Env): string => env.HOME ?? homedir();
export const localeOf = (env: Env): string => env.LC_ALL || env.LC_MESSAGES || env.LANG || '';

/** Where programs, icons and the like are, the person's own first. */
export function dataFolders(env: Env): readonly string[] {
  const own = env.XDG_DATA_HOME || join(homeOf(env), '.local/share');
  const shared = (env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':');
  // Flatpak adds its own folders only to sessions that read its script.
  const packed = [join(own, 'flatpak/exports/share'), '/var/lib/flatpak/exports/share'];
  return [...new Set([own, ...shared.filter((folder) => folder.startsWith('/')), ...packed])];
}

/** A folder or a file that is not there is no error: most of these are not. */
export async function orNothing<Value>(value: Promise<Value>): Promise<Value | undefined> {
  try {
    return await value;
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'EACCES') return undefined;
    throw error;
  }
}

/** The links at any depth. It goes through none of them, wherever they lead. */
export async function* linksIn(folder: string): AsyncGenerator<string> {
  for (const item of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, item.name);
    if (item.isSymbolicLink()) yield path;
    else if (item.isDirectory()) yield* linksIn(path);
  }
}

export function isWithin(folder: string, path: string): boolean {
  const way = relative(folder, path);
  return way !== '..' && !way.startsWith('../') && !isAbsolute(way);
}
