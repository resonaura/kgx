/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Program } from '../program.js';
import { isWithin, orNothing } from './folders.js';
import { pictureIn, readTexts, type Texts } from './plist.js';

/** A list or a file of icons that is larger than this is neither. */
const MOST_BYTES = 32 * 1024 * 1024;

async function small(root: string, file: string): Promise<Buffer | undefined> {
  const path = await orNothing(realpath(join(root, file)));
  if (path === undefined || !isWithin(root, path)) return undefined;
  const about = await stat(path);
  return about.isFile() && about.size <= MOST_BYTES ? readFile(path) : undefined;
}

/** Takes the picture out of the icons, once for each state of the bundle. */
async function iconOf(
  root: string,
  texts: Texts,
  modified: number,
  cache: string,
): Promise<string | undefined> {
  const name = texts.get('CFBundleIconFile');
  if (!name || name.includes('/')) return undefined;
  const key = createHash('sha256').update(`${root} ${modified}`).digest('hex').slice(0, 32);
  const file = join(cache, 'strangers', `${key}.png`);
  if (await orNothing(stat(file))) return file;
  const icons = await small(root, `Contents/Resources/${name.replace(/\.icns$/, '')}.icns`);
  const picture = icons && pictureIn(icons);
  if (!picture) return undefined;
  await mkdir(join(cache, 'strangers'), { recursive: true });
  const fresh = `${file}.${process.pid}`;
  await writeFile(fresh, picture);
  await rename(fresh, file);
  return file;
}

/**
 * A bundle that has nothing for this system in it: no manifest and no program for Linux, but one for
 * another system. It has a name and an icon, and cannot start. Undefined for anything else.
 */
export async function readStranger(
  folder: string,
  cache: string,
): Promise<Omit<Program, 'removable'> | undefined> {
  const root = await orNothing(realpath(folder));
  if (root === undefined) return undefined;
  const [list, theirs, ours, manifest] = await Promise.all([
    small(root, 'Contents/Info.plist'),
    orNothing(stat(join(root, 'Contents/MacOS'))),
    orNothing(stat(join(root, 'Contents/Linux'))),
    orNothing(stat(join(root, 'Contents/Resources/Yuzu.toml'))),
  ]);
  if (!list || !theirs?.isDirectory() || ours || manifest) return undefined;
  const { mtimeMs } = await stat(join(root, 'Contents/Info.plist'));
  let texts: Texts;
  try {
    texts = readTexts(list);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    // The name of the folder is still a name.
    texts = new Map();
  }
  const version = texts.get('CFBundleShortVersionString') ?? texts.get('CFBundleVersion');
  const icon = await iconOf(root, texts, mtimeMs, cache);
  return {
    // It cannot be taken for a program of this system that has the same name.
    id: `elsewhere:${root}`,
    name:
      texts.get('CFBundleDisplayName') || texts.get('CFBundleName') || basename(root).slice(0, -4),
    keywords: [],
    categories: [],
    types: [],
    exec: '',
    terminal: false,
    path: root,
    origin: 'bundle',
    modified: mtimeMs,
    elsewhere: true,
    ...(version ? { version } : {}),
    ...(icon === undefined ? {} : { icon }),
  };
}
