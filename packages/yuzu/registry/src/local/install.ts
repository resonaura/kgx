/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  chmod,
  copyFile,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rename,
  rm,
} from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isArchive } from '@kgx/yuzu-host';
import { unpackInto } from '@kgx/yuzu-host/node';
import { ManifestError } from '../manifest/manifest.js';
import { isWithin, linksIn, orNothing } from './folders.js';
import { isImage } from './image.js';

const BUNDLE = '.app';
/** An archive that unpacks to more than this is no program. */
const LARGEST = 8 * 1024 ** 3;

/** The program is there already, in this or in another version. */
export class TakenError extends Error {
  override readonly name = 'TakenError';
}

/** Fails when a link in the folder leads out of it. */
async function checkLinks(folder: string): Promise<void> {
  const root = await realpath(folder);
  for await (const at of linksIn(folder)) {
    const real = await realpath(at).catch(() => undefined);
    if (real === undefined || !isWithin(root, real))
      throw new ManifestError(`The link ${basename(at)} leads out of the bundle.`);
  }
}

/** The one bundle in what came out of an archive, at its top or one folder below. */
async function bundleIn(folder: string): Promise<string> {
  const found: string[] = [];
  const top = await readdir(folder, { withFileTypes: true });
  const folders = top.filter((item) => item.isDirectory());
  for (const { name } of folders) {
    if (name.endsWith(BUNDLE)) found.push(join(folder, name));
    else
      for (const inner of await readdir(join(folder, name), { withFileTypes: true }))
        if (inner.isDirectory() && inner.name.endsWith(BUNDLE))
          found.push(join(folder, name, inner.name));
  }
  const [only] = found;
  if (only === undefined) throw new ManifestError('There is no program in this archive.');
  if (found.length > 1) throw new ManifestError('There is more than one program in this archive.');
  return only;
}

/** A program beside its goal, where nobody sees it. */
export interface Staged {
  readonly path: string;
  /** Puts it to its place with one step. */
  readonly settle: () => Promise<string>;
  readonly drop: () => Promise<void>;
}

/** Brings a copy of the program at `from` near `folder`: a bundle, an image or an archive. */
export async function stage(from: string, folder: string): Promise<Staged> {
  await mkdir(folder, { recursive: true });
  const own = await mkdtemp(join(folder, '.new-'));
  const drop = (): Promise<void> => rm(own, { recursive: true, force: true });
  try {
    let path = join(own, basename(from));
    const about = await lstat(from);
    if (about.isDirectory() && from.endsWith(BUNDLE)) {
      await cp(from, path, { recursive: true, verbatimSymlinks: true });
    } else if (about.isFile() && isImage(from)) {
      await copyFile(from, path);
      await chmod(path, 0o755);
    } else if (about.isFile() && isArchive(from)) {
      await unpackInto(from, own, { most: LARGEST });
      path = await bundleIn(own);
    } else {
      throw new ManifestError(`${basename(from)} is no program that can be installed.`);
    }
    if (path.endsWith(BUNDLE)) await checkLinks(path);
    return {
      path,
      drop,
      settle: async () => {
        const name = basename(path);
        let to = join(folder, name);
        const dot = name.lastIndexOf('.');
        for (let count = 2; await orNothing(lstat(to)); count += 1)
          to = join(folder, `${name.slice(0, dot)} ${count}${name.slice(dot)}`);
        await rename(path, to);
        return to;
      },
    };
  } catch (error) {
    await drop();
    throw error;
  }
}
