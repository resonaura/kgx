/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ProgramLink } from '../links.js';
import { reminderOf } from './library/change.js';
import { placeOf } from './library/types.js';
import type { RemindersSession } from './session.js';

/** Goes to a reminder or a list, or writes a line down. */
export function followReminders(session: RemindersSession, links: readonly ProgramLink[]): void {
  for (const { kind, name } of links) {
    if (kind === 'reminder') {
      const reminder = reminderOf(session.library, name);
      if (!reminder) continue;
      session.go(reminder.done === null ? reminder.list : 'completed');
      session.set({ chosen: [name] });
    } else if (kind === 'reminders') {
      if (placeOf(name) || session.library.lists.some(({ id }) => id === name)) session.go(name);
    } else if (kind === 'new-reminder') {
      const id = session.add(name.slice(0, 2000));
      const made = id === null ? undefined : reminderOf(session.library, id);
      if (!made) continue;
      session.go(made.list);
      session.set({ chosen: [made.id] });
    }
  }
}
