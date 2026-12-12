/* SPDX-License-Identifier: Apache-2.0. */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { IconSources } from '../icon/build.js';
import {
  IdentityError,
  parseIdentity,
  type AppIdentity,
  type PackageDefaults,
} from './identity.js';

export const IDENTITY_FILE = 'kgx.json';

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    throw new IdentityError([
      `${path} could not be read: ${error instanceof Error ? error.message : String(error)}`,
    ]);
  }
}

/** Reads `kgx.json` from a project, with `package.json` filling the gaps. */
export async function readIdentity(dir: string): Promise<AppIdentity> {
  const path = join(dir, IDENTITY_FILE);
  if (!existsSync(path)) throw new IdentityError([`${IDENTITY_FILE} is missing in ${dir}`]);
  const pkgPath = join(dir, 'package.json');
  const pkg = existsSync(pkgPath) ? await readJson(pkgPath) : {};
  const defaults: PackageDefaults = typeof pkg === 'object' && pkg !== null ? pkg : {};
  return parseIdentity(await readJson(path), defaults);
}

/** Reads an icon file `kgx.json` names; a missing file is an error, not a silent fallback. */
export async function readIconFile(dir: string, path: string): Promise<Uint8Array> {
  try {
    return new Uint8Array(await readFile(resolve(dir, path)));
  } catch {
    throw new IdentityError([`icon file ${path} is missing`]);
  }
}

/** Reads explicit icon files or the bundled brand when `icon` was omitted. */
export async function readIconSources(dir: string, identity: AppIdentity): Promise<IconSources> {
  const read = (path: string) => readIconFile(dir, path);
  const { png, ico, icns, linux } = identity.icon;
  return {
    png: await read(png),
    ...(ico ? { ico: await read(ico) } : {}),
    ...(icns ? { icns: await read(icns) } : {}),
    ...(linux
      ? {
          linux: new Map(
            await Promise.all(
              Object.entries(linux).map(
                async ([size, path]) => [Number(size), await read(path)] as const,
              ),
            ),
          ),
        }
      : {}),
  };
}
