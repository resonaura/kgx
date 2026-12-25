/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readdir, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { ManifestError, parseManifest, type Manifest } from '../manifest/manifest.js';

/** A program on the disk: `Name.app`. */
export interface Bundle {
  readonly path: string;
  readonly resources: string;
  readonly manifest: Manifest;
  /** The built program. */
  readonly main: string;
  readonly icon?: string;
}

const ENDING = '.app';

/** The file, once it is sure that no link leads out of the bundle. */
async function own(root: string, file: string): Promise<string> {
  let path: string;
  try {
    path = await realpath(join(root, file));
  } catch (cause) {
    throw new ManifestError(`The bundle has no ${file}.`, { cause });
  }
  const way = relative(root, path);
  if (way.startsWith('..') || isAbsolute(way))
    throw new ManifestError(`${file} leads out of the bundle.`);
  return path;
}

/** Opens a bundle, and fails with a reason that can be shown where it is none. */
export async function readBundle(folder: string): Promise<Bundle> {
  const path = await realpath(resolve(folder)).catch((cause: unknown) => {
    throw new ManifestError(`There is no bundle at ${folder}.`, { cause });
  });
  const resources = join(path, 'Contents/Resources');
  const manifest = parseManifest(
    await readFile(await own(path, 'Contents/Resources/Yuzu.toml'), 'utf8'),
  );
  const at = (file: string): Promise<string> => own(path, join('Contents/Resources', file));
  return {
    path,
    resources,
    manifest,
    main: await at(manifest.main),
    ...(manifest.icon === undefined ? {} : { icon: await at(manifest.icon) }),
  };
}

export interface FoundBundles {
  readonly bundles: readonly Bundle[];
  /** One bundle that is broken does not hide the others. */
  readonly broken: readonly { readonly path: string; readonly reason: string }[];
}

/** The bundles that lie in a folder. A folder that is not there has none. */
export async function findBundles(folder: string): Promise<FoundBundles> {
  const names = await readdir(folder).catch((error: unknown) => {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT') return [];
    throw error;
  });
  const bundles: Bundle[] = [];
  const broken: { path: string; reason: string }[] = [];
  for (const name of names.filter((item) => item.endsWith(ENDING)).toSorted()) {
    const path = join(folder, name);
    try {
      bundles.push(await readBundle(path));
    } catch (error) {
      broken.push({ path, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return { bundles, broken };
}
