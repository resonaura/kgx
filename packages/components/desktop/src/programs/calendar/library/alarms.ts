/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TIME_LOCALE, type TimeLocale } from '../../../locale/state.js';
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
export function watchAlarms({
  events,
  ring,
  onError,
  everyMs = 15_000,
  now = Date.now,
  zone = ownZone,
  system = () => TIME_LOCALE,
}: AlarmsOptions): () => void {
  let before = now();
  let busy = false;
  const look = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      const all = await events();
      const until = now();
      // A clock that was set back does not ring the same again.
      if (until <= before) return;
      const due = alarmsBetween(all, before, until, zone()).toSorted((a, b) => a.rings - b.rings);
      before = until;
      for (const { event, at, what, start, end } of due)
        ring({
          name: `${event.id}\n${at}`,
          title: what.title || say(system().preferredLanguages, 'New Event'),
          body: [spanWords(start, end, what, system()), what.place].filter(Boolean).join('\n'),
        });
    } catch (error) {
      onError?.(error);
    } finally {
      busy = false;
    }
  };
  const isHidden = (): boolean => typeof document !== 'undefined' && Boolean(document.hidden);
  let timer: ReturnType<typeof setInterval> | null = null;
  const startTimer = (): void => {
    if (timer !== null || isHidden()) return;
    timer = setInterval(() => void look(), everyMs);
  };
  const stopTimer = (): void => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
  const onVisibility = (): void => {
    if (isHidden()) {
      stopTimer();
    } else {
      void look();
      startTimer();
    }
  };
  startTimer();
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  return () => {
    stopTimer();
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}
