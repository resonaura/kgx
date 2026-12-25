/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ProgramLink } from '../links.js';
import { placed } from './library/change.js';
import { nameOf, type CalendarSession } from './session.js';
import { dayOf } from './time/zone.js';

export interface NewEvent {
  readonly title: string;
  /** Times on the wall. */
  readonly start: number;
  readonly end: number;
  readonly allDay: boolean;
}

function readEvent(text: string): NewEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // A link can come from anyone, and one that says nothing does nothing.
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { title, start, end, allDay }: Partial<Record<keyof NewEvent, unknown>> = value;
  const good =
    typeof title === 'string' &&
    typeof start === 'number' &&
    typeof end === 'number' &&
    Math.abs(start) < 8e15 &&
    Math.abs(end) < 8e15 &&
    end > start;
  return good ? { title, start, end, allDay: allDay === true } : null;
}

/** Goes to a time of an event, or writes down a new one. */
export function followCalendar(session: CalendarSession, links: readonly ProgramLink[]): void {
  for (const { kind, name } of links) {
    if (kind === 'event') {
      const [start = '', ...named] = name.split('\n');
      if (!/^-?\d{1,15}$/.test(start)) continue;
      session.set({ day: dayOf(Number(start)), picked: named.join('\n'), query: '', dialog: null });
    } else if (kind === 'new-event') {
      const event = readEvent(name);
      if (!event) continue;
      const { calendar } = session.store.state().preferences;
      const { title, start, end, allDay } = event;
      const empty = { title, place: '', text: '', url: '', start: '', end: '', allDay };
      const draft = {
        ...empty,
        status: 'confirmed',
        alarms: [],
        calendar,
        zone: session.zone,
      } as const;
      session.write(placed(draft, start, end, allDay, session.zone), null);
      const written = session.store.state().events.at(-1)?.id;
      session.set({ day: dayOf(start), query: '' });
      const one = session.around().find(({ event: { id } }) => id === written);
      session.set({ picked: one ? nameOf(one) : null });
    }
  }
}
