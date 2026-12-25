/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseEntry, type DesktopEntry } from './entry.js';

export type Env = Readonly<Record<string, string | undefined>>;

const home = (env: Env): string => env.HOME ?? homedir();

/** Where programs, icons and the like are, the person's own first. */
export function dataFolders(env: Env): readonly string[] {
  const own = env.XDG_DATA_HOME || join(home(env), '.local/share');
  const shared = (env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':');
  return [...new Set([own, ...shared.filter((folder) => folder.startsWith('/'))])];
}

export const stateFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/desktop.json');

/** The settings of the programs in bundles. */
export const programsFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/programs.json');

export const cacheFolder = (env: Env): string =>
  join(env.XDG_CACHE_HOME || join(home(env), '.cache'), 'yuzuos');

export const localeOf = (env: Env): string => env.LC_ALL || env.LC_MESSAGES || env.LANG || '';

/** The folders of the person by the names they have here: `XDG_MUSIC_DIR="$HOME/Musik"`. */
export async function userPlaces(
  env: Env,
  home: string,
): Promise<Readonly<Record<string, string>>> {
  const file = join(env.XDG_CONFIG_HOME || join(home, '.config'), 'user-dirs.dirs');
  const text = (await orNothing(readFile(file, 'utf8'))) ?? '';
  const names: Readonly<Record<string, string>> = {
    DESKTOP: 'desktop',
    DOCUMENTS: 'documents',
    DOWNLOAD: 'downloads',
    MUSIC: 'music',
    PICTURES: 'pictures',
    VIDEOS: 'videos',
  };
  const places: Record<string, string> = {};
  for (const [, key = '', value = ''] of text.matchAll(/^XDG_(\w+)_DIR="(.*)"\s*$/gm)) {
    const path = value.replace(/^\$HOME(?=\/|$)/, home).replace(/(?<=.)\/+$/, '');
    // `$HOME/` alone says that there is no such folder.
    if (names[key] !== undefined && path.startsWith('/') && path !== home)
      places[names[key]] = path;
  }
  return places;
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

/** All programs, `more` being folders like those of the system. A file in an earlier folder hides that of the same name in a later one. */
export async function readApps(
  env: Env,
  more: readonly string[] = [],
): Promise<readonly DesktopEntry[]> {
  const seen = new Set<string>();
  const entries: DesktopEntry[] = [];
  for (const folder of [...dataFolders(env), ...more]) {
    const root = join(folder, 'applications');
    const files = (await orNothing(readdir(root, { recursive: true }))) ?? [];
    for (const file of files.toSorted()) {
      if (!file.endsWith('.desktop')) continue;
      const id = file.slice(0, -'.desktop'.length).replaceAll('/', '-');
      if (seen.has(id)) continue;
      const path = join(root, file);
      const text = await orNothing(readFile(path, 'utf8'));
      if (text === undefined) continue;
      seen.add(id);
      const entry = parseEntry(text, id, { path, locale: localeOf(env) });
      if (entry) entries.push(entry);
    }
  }
  return entries.toSorted((a, b) => a.name.localeCompare(b.name));
}
