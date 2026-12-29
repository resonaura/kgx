/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  DAY,
  HOUR,
  linkTo,
  ownZone,
  readReminderLine,
  wallAt,
  type NewEvent,
} from '@kgx/desktop/data';
import { lengthIn, whenIn } from '../answers/when.js';
import type { SearchHost } from '../host.js';
import type { Found, SearchProvider } from '../provider.js';
import { writeClock, writeDate } from './answers.js';
import { writeDue } from './reminders.js';

const NOTE = /^(?:note|new note|заметка|новая заметка|нотатка|нова нотатка)[\s:]+(\S.*)$/isu;
const EVENT = /^(?:event|new event|meeting|событие|встреча|подія|зустріч)[\s:]+(\S.*)$/isu;
const REMINDER =
  /^(?:remind me(?: to)?|(?:new )?reminder|напомни(?:ть)?(?: мне)?|(?:новое )?напоминание|нагадай(?: мені)?|(?:нове )?нагадування)[\s:]+(\S.*)$/isu;
const TIMER = /^(?:timer|таймер)[\s:]+(\S.*)$/isu;

export function writeLength(ms: number): string {
  const all = Math.round(ms / 1000);
  const parts = [
    [Math.floor(all / 3600), 'h'],
    [Math.floor(all / 60) % 60, 'min'],
    [all % 60, 's'],
  ] as const;
  return parts.flatMap(([count, unit]) => (count > 0 ? [`${count} ${unit}`] : [])).join(' ');
}

/** The event that a person writes in words; at the next full hour when no time is said. */
export function eventIn(text: string, wall: number): NewEvent {
  const when = whenIn(text, wall);
  const start = Math.floor(wall / HOUR) * HOUR + HOUR;
  const { rest, ...times } = when ?? { rest: text, start, end: start + HOUR, allDay: false };
  return { title: rest.trim() || 'New Event', ...times };
}

/** Writes down notes, events, reminders and timers from the search itself. */
export const create = ({
  open,
  appOf,
  timers,
  now = Date.now,
  zone = ownZone(),
}: SearchHost): SearchProvider => ({
  id: 'create',
  group: 'New',
  priority: 150,
  search: (query): readonly Found[] => {
    const note = NOTE.exec(query)?.[1]?.trim();
    if (note !== undefined) {
      const app = appOf('notes');
      const run = (): void => open(app, [linkTo('new-note', note)]);
      return [
        {
          key: 'note',
          score: 1,
          title: note,
          detail: 'New note',
          icon: { app },
          actions: [{ id: 'create', label: 'Create Note', run }],
        },
      ];
    }
    const line = REMINDER.exec(query)?.[1]?.trim();
    if (line !== undefined) {
      const app = appOf('reminders');
      const { title, due } = readReminderLine(line, wallAt(now(), zone));
      const run = (): void => open(app, [linkTo('new-reminder', line)]);
      return [
        {
          key: 'reminder',
          score: 1,
          title: title || line,
          detail: due === null ? 'New reminder' : writeDue(due),
          icon: { app },
          actions: [{ id: 'create', label: 'Create Reminder', run }],
        },
      ];
    }
    const words = EVENT.exec(query)?.[1];
    if (words !== undefined) {
      const app = appOf('calendar');
      const event = eventIn(words, wallAt(now(), zone));
      const { title, start, end, allDay } = event;
      const time = allDay ? 'All day' : `${writeClock(start)} – ${writeClock(end)}`;
      const last = allDay && end - start > DAY ? ` – ${writeDate(end - DAY)}` : '';
      const run = (): void => open(app, [linkTo('new-event', JSON.stringify(event))]);
      return [
        {
          key: 'event',
          score: 1,
          title,
          detail: `${writeDate(start)}${last}, ${time}`,
          icon: { app },
          actions: [{ id: 'create', label: 'Create Event', run }],
          preview: {
            title,
            detail: 'New event',
            rows: [
              ['Day', `${writeDate(start)}${last}`],
              ['Time', time],
            ],
          },
        },
      ];
    }
    const length = timers ? lengthIn(TIMER.exec(query)?.[1] ?? '') : null;
    if (timers && length) {
      const title = length.rest || 'Timer';
      const run = (): void => timers.start(length.ms, title);
      return [
        {
          key: 'timer',
          score: 1,
          title: `${writeLength(length.ms)}${length.rest ? `: ${length.rest}` : ''}`,
          detail: 'New timer',
          icon: { name: 'clock' },
          actions: [{ id: 'start', label: 'Start Timer', run }],
        },
      ];
    }
    if (!timers || !/^(timers?|таймер)/iu.test(query)) return [];
    return timers.state().map(({ id, title, ends }) => ({
      key: id,
      score: 0.9,
      title,
      detail: `${writeLength(Math.max(1000, ends - now()))} left`,
      icon: { name: 'clock' },
      actions: [{ id: 'cancel', label: 'Cancel Timer', run: () => timers.cancel(id) }],
    }));
  },
});
