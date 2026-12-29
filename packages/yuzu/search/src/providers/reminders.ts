/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dayOf, dueOf, isDay, linkTo, ownZone, wallAt, type Reminder } from '@kgx/desktop/data';
import { matchName } from '@kgx/shell';
import { whenIn } from '../answers/when.js';
import type { SearchHost } from '../host.js';
import type { Found, SearchProvider } from '../provider.js';
import { wordsIn } from '../words.js';
import { writeClock, writeDate } from './answers.js';

const MOST = 8;

/** A day, and its hour where there is one. */
export function writeDue(due: string): string {
  const wall = dueOf({ due });
  if (wall === null) return '';
  return isDay(due) ? writeDate(wall) : `${writeDate(wall)}, ${writeClock(wall)}`;
}

export const reminders = ({
  reminders: read,
  open,
  appOf,
  now = Date.now,
  zone = ownZone(),
}: SearchHost): SearchProvider => ({
  id: 'reminder',
  group: 'Reminders',
  priority: 66,
  takes: (query) => read !== undefined && query.length > 1,
  search: async (query) => {
    const all = (await read?.()) ?? [];
    const wall = wallAt(now(), zone);
    const asked = whenIn(query, wall);
    const day = asked && asked.rest === '' ? dayOf(asked.start) : null;
    const app = appOf('reminders');
    const scoreOf = (reminder: Reminder): number => {
      if (day !== null) {
        const due = dueOf(reminder);
        return due !== null && dayOf(due) === day && reminder.done === null ? 0.94 : 0;
      }
      const best = Math.max(
        matchName(query, reminder.title) * 0.95,
        matchName(query, reminder.notes) * 0.6,
        ...reminder.tags.map((tag) => matchName(query.replace(/^#/, ''), tag) * 0.8),
      );
      // What is done is sought more seldom.
      return reminder.done === null ? best : best * 0.7;
    };
    return all
      .map((reminder) => ({ reminder, score: scoreOf(reminder) }))
      .filter(({ score }) => score > 0.4)
      .toSorted((a, b) => b.score - a.score)
      .slice(0, MOST)
      .map(({ reminder, score }): Found => {
        const { id, title, notes, tags, due, done, spot } = reminder;
        const when = due === null ? '' : writeDue(due);
        return {
          key: id,
          score,
          title: title || 'New Reminder',
          detail: done === null ? when || notes : 'Completed',
          icon: { app },
          actions: [
            { id: 'open', label: 'Open Reminder', run: () => open(app, [linkTo('reminder', id)]) },
            ...(done === null
              ? [
                  {
                    id: 'complete',
                    label: 'Complete',
                    run: () => open(app, [linkTo('finish-reminder', id)]),
                  },
                ]
              : []),
          ],
          preview: {
            title: title || 'New Reminder',
            detail: when,
            marks: wordsIn(query),
            ...(notes === '' ? {} : { text: notes }),
            rows: [
              ...(tags.length === 0 ? [] : [['Tags', tags.join(', ')] as const]),
              ...(spot === null ? [] : [['Place', spot.name] as const]),
            ],
          },
        };
      });
  },
});
