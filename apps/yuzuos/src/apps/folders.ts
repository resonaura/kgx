/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { dataFolders, orNothing, type Env } from '@kgx/yuzu-registry/node';

const home = (env: Env): string => env.HOME ?? homedir();

export const stateFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/desktop.json');

/** The settings of the programs in bundles. */
export const programsFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/programs.json');

/** The settings of a program that runs on another desktop, which no shell keeps. */
export const aloneFile = (env: Env, app: string): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/alone', `${app}.json`);

/** The events of the person: the calendar writes them, and the shell reads them for its alarms. */
export const calendarFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/calendar/calendar.db');
};

export const notesFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/notes/notes.db');
};

/** What the search remembers: `habits.json`, `timers.json`. */
export const searchFile = (env: Env, name: string): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/search', name);

export const cacheFolder = (env: Env): string =>
  join(env.XDG_CACHE_HOME || join(home(env), '.cache'), 'yuzuos');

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

/** Where it is written which programs the person has allowed. */
export const trustedFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/trusted.json');
