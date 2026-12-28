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
 * What waits works in threads of their own, which are files of their own. In one executable such a
 * file is an entry beside the main one, under the name that Bun gives it there.
 */
const THREADS = [
  {
    client: /[\\/]yuzu[\\/]data[\\/]src[\\/]line[\\/]client\.ts$/,
    module: '@kgx/yuzu-data/worker',
  },
  {
    client: /[\\/]yuzu[\\/]monitor[\\/]src[\\/]client\.ts$/,
    module: '@kgx/yuzu-monitor/collector',
  },
] as const;

const ownThreads = {
  name: 'own-threads',
  setup: ({ onLoad }: Loader) => {
    for (const { client, module } of THREADS)
      onLoad({ filter: client }, async ({ path }) => {
        const text = await readFile(path, 'utf8');
        const contents = text.replace(
          `import.meta.resolve('${module}')`,
          `new URL('./${module.split('/').at(-1)}.js', import.meta.url).href`,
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
      fileURLToPath(new URL('../../../packages/yuzu/monitor/src/collector.ts', import.meta.url)),
    ],
    naming: '[name].[ext]',
    compile: { outfile },
    conditions: ['development'],
    minify: true,
    plugins: [ownThreads, kgxNativeBunPlugin()],
  });
  if (!success) throw new AggregateError(logs, 'The host is not built.');
  return outfile;
}
