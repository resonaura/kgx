/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { provideMapHost, type MapHost } from '../library.js';
import type { NativeLibraryOptions } from './library.js';
import type { Drawing } from './page.js';

export type { Drawing };
/** Where the build puts the files, inside of the folder that is given. */
export const MAP_FILES = {
  library: 'library.cjs',
  worker: 'worker.mjs',
} as const;

interface Built {
  readonly openLibrary: (options: NativeLibraryOptions) => MapHost;
}
const isBuilt = (value: unknown): value is Built =>
  typeof value === 'object' &&
  value !== null &&
  'openLibrary' in value &&
  typeof value.openLibrary === 'function';

/** Lets maps run in a program without a page, with the files of the build in `folder`. */
export function provideNativeMaps(folder: string, drawing: Drawing): void {
  provideMapHost(async () => {
    const file = join(folder, MAP_FILES.library);
    const built: unknown = createRequire(file)(file);
    if (!isBuilt(built)) throw new Error(`${file} is no library of maps.`);
    const worker = pathToFileURL(join(folder, MAP_FILES.worker)).href;
    return built.openLibrary({ drawing, worker });
  });
}
