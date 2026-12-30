/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAP_FILES } from '@kgx/maps/native';
import { rolldown } from 'rolldown';

const PAGE = fileURLToPath(import.meta.resolve('@kgx/maps/native/page'));
const THREAD = fileURLToPath(import.meta.resolve('@kgx/maps/native/thread'));

/** Names of a page that MapLibre uses, and that the native host of the maps has instead. */
const PAGE_NAMES = [
  'cancelAnimationFrame',
  'createImageBitmap',
  'devicePixelRatio',
  'document',
  'fetch',
  'HTMLCanvasElement',
  'HTMLElement',
  'HTMLImageElement',
  'HTMLVideoElement',
  'ImageBitmap',
  'ImageData',
  'location',
  'matchMedia',
  'OffscreenCanvas',
  'requestAnimationFrame',
  'ResizeObserver',
  'self',
  'window',
] as const;

const from = (file: string, names: readonly string[]): Record<string, [string, string]> =>
  Object.fromEntries(names.map((name) => [name, [file, name]]));

async function write(
  entry: string,
  file: string,
  format: 'cjs' | 'esm',
  inject: Record<string, [string, string]>,
): Promise<void> {
  const build = await rolldown({
    input: fileURLToPath(import.meta.resolve(entry)),
    platform: 'node',
    resolve: { conditionNames: ['development', 'import', 'module', 'default'] },
    transform: { inject },
    // The thread is imported for what it does, and nothing of it is named.
    treeshake: format === 'cjs',
  });
  try {
    await build.write({ file, format, minify: true, codeSplitting: false });
  } finally {
    await build.close();
  }
}

/** Builds what a program needs to show maps on a system without a page. */
export async function buildMaps(folder: string): Promise<void> {
  await write(
    '@kgx/maps/native/library',
    join(folder, MAP_FILES.library),
    'cjs',
    from(PAGE, PAGE_NAMES),
  );
  await write(
    '@kgx/maps/native/worker',
    join(folder, MAP_FILES.worker),
    'esm',
    from(THREAD, ['fetch', 'ImageData']),
  );
}
