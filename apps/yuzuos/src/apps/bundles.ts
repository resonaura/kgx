/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Bundle } from '@kgx/yuzu-registry/node';
import type { DesktopEntry } from './entry.js';

/** One word of a command line, by the rules of desktop entries. */
const quoted = (word: string): string =>
  `"${word.replace(/["`$\\]/g, '\\$&').replaceAll('%', '%%')}"`;

/** A bundle as one of the programs of the system, which the host of bundles runs. */
export const entryOf = ({ path, icon, manifest }: Bundle): DesktopEntry => ({
  id: manifest.id,
  name: manifest.name,
  keywords: manifest.keywords,
  types: manifest.opens,
  exec: `yuzu-host ${quoted(path)} %F`,
  ...(icon === undefined ? {} : { icon }),
  terminal: false,
  path,
});
