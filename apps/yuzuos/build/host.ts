/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kgxNativeBunPlugin } from '@kgx/native/bun';

interface Loader {
  onLoad(
    options: { readonly filter: RegExp },
    load: (file: {
      readonly path: string;
    }) => Promise<{ readonly contents: string; readonly loader: 'js' | 'ts' }>,
  ): unknown;
}

const MAIN = fileURLToPath(new URL('../src/host/main.tsx', import.meta.url));

declare const Bun: {
  build(options: {
    readonly entrypoints: readonly string[];
    readonly compile: { readonly outfile: string };
    readonly conditions: readonly string[];
    readonly minify: boolean;
    readonly naming: string;
    readonly plugins: readonly {
      readonly name: string;
      readonly setup: (builder: Loader) => void;
    }[];
  }): Promise<{ readonly success: boolean; readonly logs: readonly unknown[] }>;
};

/**
 * The database works in a thread of its own, which is a file of its own. In one executable that
 * file is an entry beside the main one, under the name that Bun gives it there.
 */
const databaseThread = {
  name: 'database-thread',
  setup: ({ onLoad }: Loader) => {
    onLoad({ filter: /[\\/]yuzu[\\/]data[\\/]src[\\/]line[\\/]client\.ts$/ }, async ({ path }) => {
      const text = await readFile(path, 'utf8');
      const contents = text.replace(
        "import.meta.resolve('@kgx/yuzu-data/worker')",
        "new URL('./worker.js', import.meta.url).href",
      );
      if (contents === text) throw new Error(`${path} finds its thread in another way now.`);
      return { contents, loader: 'ts' };
    });
  },
};

/**
 * Builds `yuzu-host` with its runtime and the engine into one file, for the system that this runs
 * on. Only Bun can do it.
 */
export async function buildHost(outfile: string, entry = MAIN): Promise<string> {
  await mkdir(dirname(outfile), { recursive: true });
  const { success, logs } = await Bun.build({
    entrypoints: [
      entry,
      fileURLToPath(new URL('../../../packages/yuzu/data/src/worker.ts', import.meta.url)),
    ],
    naming: '[name].[ext]',
    compile: { outfile },
    conditions: ['development'],
    minify: true,
    plugins: [databaseThread, kgxNativeBunPlugin()],
  });
  if (!success) throw new AggregateError(logs, 'The host is not built.');
  return outfile;
}
