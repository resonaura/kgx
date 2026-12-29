/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ProgramLink } from '../links.js';
import { reminderOf } from './library/change.js';
import { placeOf } from './library/types.js';
import type { RemindersSession } from './session.js';

/** Goes to a reminder or a list, writes a line down, or does what was chosen in a notice. */
export function followReminders(session: RemindersSession, links: readonly ProgramLink[]): void {
  for (const { kind, name } of links) {
    if (kind === 'reminder') session.show(name);
    else if (kind === 'finish-reminder') session.finish(name);
    else if (kind === 'later-reminder') session.snooze(name, 60);
    else if (kind === 'move-reminder') {
      const [id = '', start = '', day] = name.split('\n');
      if (Number.isFinite(Number.parseFloat(start)))
        session.moveTo(id, Number(start), day === 'day');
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
