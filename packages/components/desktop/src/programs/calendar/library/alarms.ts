/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TIME_LOCALE, type TimeLocale } from '../../../locale/state.js';
import { watchClock } from '../../keep/watch.js';
import { ownZone } from '../time/zone.js';
import { alarmsBetween } from './occur.js';
import type { CalendarEvent } from './types.js';
import { spanWords } from './words.js';
import { say } from '../../../locale/messages.js';

/** What the person is told. */
export interface Ring {
  /** The event, and which time of it. */
  readonly name: string;
  readonly title: string;
  readonly body: string;
}

export interface AlarmsOptions {
  readonly events: () => readonly CalendarEvent[] | Promise<readonly CalendarEvent[]>;
  readonly ring: (ring: Ring) => void;
  /** The events cannot be read. What was to ring meanwhile rings once they can be. */
  readonly onError?: (error: unknown) => void;
  readonly everyMs?: number;
  readonly now?: () => number;
  readonly zone?: () => string;
  /** The language and the hours that the message is written in. */
  readonly system?: () => TimeLocale;
}

/** Looks at the clock and tells of events in time. After a sleep it tells of what was missed. */
export const watchAlarms = ({
  events,
  ring,
  onError,
  everyMs,
  now,
  zone = ownZone,
  system = () => TIME_LOCALE,
}: AlarmsOptions): (() => void) =>
  watchClock({
    onError,
    everyMs,
    now,
    look: async (from, to) => {
      const due = alarmsBetween(await events(), from, to, zone());
      for (const { event, at, what, start, end } of due.toSorted((a, b) => a.rings - b.rings))
        ring({
          name: `${event.id}\n${at}`,
          title: what.title || say(system().preferredLanguages, 'New Event'),
          body: [spanWords(start, end, what, system()), what.place].filter(Boolean).join('\n'),
        });
    },
  });
