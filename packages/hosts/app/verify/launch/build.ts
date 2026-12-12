/* SPDX-License-Identifier: Apache-2.0. */
import { resolve } from 'node:path';
import { kgxNativeBunPlugin } from '@kgx/native/bun';

declare const Bun: {
  build(options: {
    entrypoints: string[];
    compile: { outfile: string };
    plugins: ReturnType<typeof kgxNativeBunPlugin>[];
    define: Record<string, string>;
  }): Promise<{ success: boolean; logs: unknown[] }>;
};
const [outfile, root, appId, scheme] = process.argv.slice(2);
if (!outfile || !root || !appId || !scheme)
  throw new Error('Missing packaged probe build options.');
const result = await Bun.build({
  entrypoints: [resolve(import.meta.dirname, 'app.ts')],
  compile: { outfile },
  plugins: [kgxNativeBunPlugin()],
  define: {
    KGX_PROBE_ROOT: JSON.stringify(root),
    KGX_PROBE_APP_ID: JSON.stringify(appId),
    KGX_PROBE_SCHEME: JSON.stringify(scheme),
  },
});
if (!result.success) throw new AggregateError(result.logs, 'Packaged native probe build failed.');
