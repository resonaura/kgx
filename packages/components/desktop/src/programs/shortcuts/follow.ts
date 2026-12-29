/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { linkTo, type ProgramLink } from '../links.js';
import { readJson } from './engine/items.js';
import type { RunRecord } from './library/types.js';
import type { ShortcutsSession } from './session.js';

export interface RunLink {
  /** Files for it to work with. */
  readonly files?: readonly string[];
  readonly by?: RunRecord['by'];
}

export const linkToRun = (id: string, { files = [], by = 'person' }: RunLink = {}): string =>
  linkTo('run-shortcut', `${id}\n${JSON.stringify({ files, by })}`);
export const linkToShortcut = (id: string): string => linkTo('page', id);

/** Runs or shows what the program was opened with. */
export function followShortcuts(session: ShortcutsSession, links: readonly ProgramLink[]): void {
  for (const { kind, name } of links) {
    const [id = '', told = '{}'] = name.split('\n');
    const shortcut = session.find(id);
    if (!shortcut) continue;
    if (kind === 'page') session.open(shortcut.id);
    if (kind !== 'run-shortcut') continue;
    const value = readJson(told)?.value;
    const wish =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value))
        : {};
    const files = Array.isArray(wish.files)
      ? wish.files.filter((one): one is string => typeof one === 'string')
      : [];
    const by = wish.by === 'automation' ? 'automation' : 'person';
    if (files.length > 0) void session.runWith(shortcut.id, files, by);
    else void session.run(shortcut.id, { by });
  }
}
