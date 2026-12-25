/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAll, buildBundle } from './bundle.js';
import { buildHost } from './host.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/** `--whole notes calculator` builds programs that bring runtime and engine with them. */
const [mode, ...names] = process.argv.slice(2);
if (mode === undefined) {
  for (const path of await buildAll(here('../programs'), here('../dist/programs')))
    console.log(path);
} else if (mode === '--whole' && names.length > 0) {
  const out = here('../dist/whole');
  const host = await buildHost(join(out, 'yuzu-host'));
  for (const name of names)
    console.log(await buildBundle({ source: here(`../programs/${name}`), out, host }));
} else {
  console.error('Usage: main.ts [--whole <program>…]');
  process.exitCode = 1;
}
