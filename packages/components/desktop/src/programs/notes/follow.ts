/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ProgramLink } from '../links.js';
import { ALL } from './library/types.js';
import type { NotesSession } from './session.js';
import { textBlock } from './text/types.js';

/** Goes to a note, or writes down a new one. */
export function followNotes(session: NotesSession, links: readonly ProgramLink[]): void {
  for (const { kind, name } of links) {
    if (kind === 'note' && session.note(name)) {
      session.go(ALL);
      session.select(name, { reading: true });
    } else if (kind === 'new-note' && name.trim() !== '') {
      const [title = '', ...rest] = name.trim().split('\n');
      session.create([textBlock('title', title), ...rest.map((line) => textBlock('body', line))]);
    }
  }
}
