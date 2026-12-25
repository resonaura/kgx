/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { keepIn, keepText, listChange, type Kept } from '../../keep/kept.js';
import { readCalendarText, writeCalendar } from './read.js';
import {
  EMPTY_CALENDAR,
  type CalendarChange,
  type CalendarLibrary,
  type CalendarRepository,
} from './types.js';

export type CalendarStore = Kept<CalendarLibrary>;

/** The calendar over a place that keeps a text. */
export const openCalendar = (
  port: StorePort,
  first: () => CalendarLibrary = () => EMPTY_CALENDAR,
): CalendarStore =>
  keepText(port, {
    read: readCalendarText,
    write: writeCalendar,
    first,
    empty: EMPTY_CALENDAR,
    unread: 'The saved events cannot be read. They are left alone, and new events are not kept.',
  });

function between(before: CalendarLibrary, after: CalendarLibrary): CalendarChange | null {
  if (before === after) return null;
  const events = listChange(before.events, after.events);
  const change: CalendarChange = {
    ...(before.lists === after.lists ? {} : { lists: after.lists }),
    ...(events.put.length > 0 ? { events: events.put } : {}),
    ...(events.gone.length > 0 ? { goneEvents: events.gone } : {}),
    ...(before.preferences === after.preferences ? {} : { preferences: after.preferences }),
  };
  return Object.keys(change).length > 0 ? change : null;
}

const NOTHING: CalendarLibrary = {
  lists: [],
  events: [],
  preferences: { ...EMPTY_CALENDAR.preferences },
};

/** The calendar over a repository. */
export const openKeptCalendar = (
  repository: CalendarRepository,
  first: () => CalendarLibrary = () => EMPTY_CALENDAR,
): Promise<CalendarStore> => keepIn(repository, { between, nothing: NOTHING, first });
