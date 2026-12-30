/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Repository } from '../../keep/kept.js';
import type { Rule } from '../time/rule.js';

export const COLORS = [
  'hueBlue',
  'hueGreen',
  'hueOrange',
  'hueRed',
  'hueViolet',
  'hueYellow',
  'hueTeal',
  'hueRose',
] as const;
export type Color = (typeof COLORS)[number];

export interface CalendarList {
  readonly id: string;
  readonly name: string;
  readonly color: Color;
  /** Its events are not shown. */
  readonly hidden: boolean;
}

export const STATUSES = ['confirmed', 'tentative', 'cancelled'] as const;
export type Status = (typeof STATUSES)[number];

/** What one time of an event says. */
export interface Happening {
  readonly title: string;
  readonly place: string;
  readonly text: string;
  readonly url: string;
  /** Wall times in the zone of the event: `2026-12-24T10:00:00`, or `2026-12-24` for whole days. */
  readonly start: string;
  /** The first moment after it, and of whole days the first day after it. */
  readonly end: string;
  readonly allDay: boolean;
  readonly status: Status;
  /** Minutes before the start. */
  readonly alarms: readonly number[];
}

/** One time of a repeated event that is not as its rule has it. */
export interface Changed extends Happening {
  /** When the rule has it. */
  readonly at: string;
}

export interface CalendarEvent extends Happening {
  readonly id: string;
  readonly calendar: string;
  /** Null for a time that is the same on every wall, wherever the person is. */
  readonly zone: string | null;
  readonly rule?: Rule;
  /** Times beside those of the rule, and times of it that are left out. */
  readonly extra: readonly string[];
  readonly except: readonly string[];
  readonly changed: readonly Changed[];
  readonly created: number;
  readonly edited: number;
  /** Lines of a calendar file that this program does not know, for the way back. */
  readonly rest: readonly string[];
  /** CalDAV resource URL when synced from a remote server (for two-way PUT/DELETE). */
  readonly remoteHref?: string;
  /** CalDAV entity tag for conflict-aware updates. */
  readonly etag?: string;
  /** True for read-only subscribed feeds (e.g., Google Secret iCal / webcal://). */
  readonly readOnly?: boolean;
}

export const VIEWS = ['day', '3day', 'week', 'month', 'year'] as const;
export type CalendarView = (typeof VIEWS)[number];

export interface CalendarPreferences {
  readonly view: CalendarView;
  readonly sidebar: boolean;
  /** Where new events go. */
  readonly calendar: string;
}

export interface CalendarLibrary {
  readonly lists: readonly CalendarList[];
  readonly events: readonly CalendarEvent[];
  readonly preferences: CalendarPreferences;
}

/** What is another in a library since it was saved last. What is left out is as it was. */
export interface CalendarChange {
  readonly lists?: readonly CalendarList[];
  readonly events?: readonly CalendarEvent[];
  readonly goneEvents?: readonly string[];
  readonly preferences?: CalendarPreferences;
}

/** Where the events of a person are kept. */
export type CalendarRepository = Repository<CalendarLibrary, CalendarChange>;

export const FIRST_LIST = 'home';
export const EMPTY_CALENDAR: CalendarLibrary = {
  lists: [
    { id: FIRST_LIST, name: 'Home', color: 'hueBlue', hidden: false },
    { id: 'work', name: 'Work', color: 'hueGreen', hidden: false },
  ],
  events: [],
  preferences: { view: 'week', sidebar: true, calendar: FIRST_LIST },
};

/** Clean fresh calendar for real OS sessions: one local calendar, zero sample events or lists. */
export const CLEAN_CALENDAR: CalendarLibrary = {
  lists: [{ id: FIRST_LIST, name: 'Calendar', color: 'hueBlue', hidden: false }],
  events: [],
  preferences: { view: 'week', sidebar: true, calendar: FIRST_LIST },
};
