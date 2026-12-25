/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fileURLToPath } from 'node:url';
import { buildAll } from './bundle.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

for (const path of await buildAll(here('../programs'), here('../dist/programs'))) {
  console.log(path);
}
