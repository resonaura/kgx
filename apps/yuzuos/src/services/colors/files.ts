/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { Profile, type ProfileEntry, type ProfilePlace } from '@kgx/desktop';

const KINDS = new Set(['.icc', '.icm']);
/** Tables of large printers come to a few megabytes; what is larger is no profile. */
const MOST = 32 * 1024 * 1024;
const DEEP = 4;

export interface ProfileFolder {
  readonly path: string;
  readonly place: ProfilePlace;
}
/** Where the systems of freedesktop.org keep profiles. */
export function profileFolders(env: NodeJS.ProcessEnv, home: string): readonly ProfileFolder[] {
  return [
    { path: '/usr/share/color/icc', place: 'system' },
    { path: '/var/lib/color/icc', place: 'local' },
    { path: '/var/lib/colord/icc', place: 'local' },
    { path: '/usr/local/share/color/icc', place: 'local' },
    { path: ownFolder(env, home), place: 'user' },
  ];
}
export const ownFolder = (env: NodeJS.ProcessEnv, home: string): string =>
  join(env.XDG_DATA_HOME || join(home, '.local/share'), 'icc');

const isMissing = (error: unknown): boolean =>
  error instanceof Error &&
  'code' in error &&
  (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'EACCES');

async function filesIn(folder: string, deep = DEEP): Promise<readonly string[]> {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  const found: string[] = [];
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory() && deep > 0) found.push(...(await filesIn(path, deep - 1)));
    else if (KINDS.has(extname(entry.name).toLowerCase())) found.push(path);
  }
  return found;
}

export async function readProfile(path: string): Promise<Uint8Array> {
  const { size } = await stat(path);
  if (size > MOST) throw new Error('The profile is invalid.');
  return new Uint8Array(await readFile(path));
}

/** What a file has. One that is no profile is told of too: First Aid says what is wrong with it. */
export async function entryOf(path: string, place: ProfilePlace): Promise<ProfileEntry | null> {
  const plain = {
    id: path,
    path,
    place,
    locked: place !== 'user',
  };
  try {
    const profile = new Profile(await readProfile(path));
    const { class: kind, space } = profile.header;
    return {
      ...plain,
      name: profile.text('desc') ?? basename(path, extname(path)),
      class: kind,
      space,
    };
  } catch (error) {
    if (isMissing(error)) return null;
    return { ...plain, name: basename(path, extname(path)), class: '', space: '' };
  }
}

/** All profiles of the folders; the same file through two ways is there once. */
export async function profilesIn(folders: readonly ProfileFolder[]): Promise<ProfileEntry[]> {
  const found = new Map<string, ProfileEntry>();
  for (const { path, place } of folders)
    for (const file of await filesIn(path)) {
      const entry = found.has(file) ? null : await entryOf(file, place);
      if (entry) found.set(file, entry);
    }
  return [...found.values()].toSorted((one, other) => one.name.localeCompare(other.name));
}

/** Writes beside the file and puts it into its place, so that there is always a whole one. */
export async function writeWhole(path: string, bytes: Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const next = `${path}.new`;
  await writeFile(next, bytes, { mode: 0o644 });
  await rename(next, path);
}

/** Puts a profile to those of the person, beside others of the same name. */
export async function addProfile(folder: string, name: string, bytes: Uint8Array): Promise<string> {
  const stem =
    name
      .replace(/[/\\:\0]/g, '-')
      .replace(/^\.+/, '')
      .trim()
      .slice(0, 120) || 'Profile';
  const taken = new Set(await filesIn(folder, 0));
  let path = join(folder, `${stem}.icc`);
  for (let count = 2; taken.has(path); count += 1) path = join(folder, `${stem} ${count}.icc`);
  await writeWhole(path, bytes);
  return path;
}
export const removeProfile = (path: string): Promise<void> => rm(path);

export const sumOf = (bytes: Uint8Array): string => createHash('md5').update(bytes).digest('hex');
