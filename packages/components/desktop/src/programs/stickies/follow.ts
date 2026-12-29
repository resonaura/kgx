/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ProgramLink } from '../links.js';
import { readPlain } from '../notes/text/markdown.js';
import type { StickiesSession } from './session.js';

/** Sticks a note with the words that the program was opened with. */
export function followStickies(session: StickiesSession, links: readonly ProgramLink[]): void {
  for (const { kind, name } of links)
    if (kind === 'new-note') session.create(name === '' ? undefined : readPlain(name));
}
