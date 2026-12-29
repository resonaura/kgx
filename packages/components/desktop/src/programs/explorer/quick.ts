/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MenuEntry } from '@kgx/ui';
import type { FileAction } from '../shortcuts/files.js';

/** What else can be done with files, by the shortcuts of the person. */
export interface QuickActions {
  /** Asked again for each menu. */
  readonly list: () => readonly FileAction[];
  readonly run: (id: string, paths: readonly string[]) => void;
}

/** The part of the menu of a file. A click on one of several that are chosen means all of them. */
export function quickMenu(
  label: string,
  quick: QuickActions | undefined,
  path: string | undefined,
  chosen: () => readonly string[],
): readonly MenuEntry[] {
  const own = quick?.list() ?? [];
  if (!quick || own.length === 0 || path === undefined) return [];
  const all = chosen();
  const paths = all.includes(path) ? all : [path];
  return [
    {
      label,
      submenu: own.map(({ id, name }) => ({ label: name, onSelect: () => quick.run(id, paths) })),
    },
  ];
}
