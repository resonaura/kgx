/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Color } from '../../calendar/library/types.js';
import type { Rule } from '../../calendar/time/rule.js';
import type { Repository } from '../../keep/kept.js';

export { COLORS, type Color } from '../../calendar/library/types.js';

/** From none to high. */
export const PRIORITIES = [0, 1, 2, 3] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Somewhere on the earth, and whether the person comes there or goes away. */
export interface Spot {
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly when: 'arriving' | 'leaving';
}

export interface Reminder {
  readonly id: string;
  readonly list: string;
  readonly section: string | null;
  /** The reminder that this one is a step of. */
  readonly parent: string | null;
  /** Its place by hand among those beside it. */
  readonly order: number;
  readonly title: string;
  readonly notes: string;
  readonly url: string;
  /** The time on the wall wherever the person is, `2026-12-24T10:00:00`, or a day without one. */
  readonly due: string | null;
  readonly rule?: Rule;
  /** Minutes before the time at which it is told of once more. */
  readonly early: number | null;
  readonly spot: Spot | null;
  readonly flagged: boolean;
  readonly priority: Priority;
  readonly tags: readonly string[];
  /** A picture as a data address. */
  readonly image: string | null;
  /** When it was done. */
  readonly done: number | null;
  readonly created: number;
  readonly edited: number;
}

export interface Section {
  readonly id: string;
  readonly name: string;
}

export const DATES = ['any', 'today', 'overdue', 'week', 'none'] as const;
export type DateRule = (typeof DATES)[number];

/** What comes into a list by itself. */
export interface SmartRules {
  /** All of them have to be true, or any one. */
  readonly all: boolean;
  readonly tags: readonly string[];
  readonly date: DateRule;
  readonly flagged: boolean;
  readonly priorities: readonly Priority[];
  readonly lists: readonly string[];
}

export const SORTS = ['manual', 'due', 'created', 'priority', 'title'] as const;
export type Sort = (typeof SORTS)[number];

export interface ReminderList {
  readonly id: string;
  readonly name: string;
  readonly color: Color;
  /** The name of an icon, or an emoji. */
  readonly icon: string;
  readonly group: string | null;
  /** What is bought finds its section by itself. */
  readonly groceries: boolean;
  readonly look: 'list' | 'columns';
  readonly sort: Sort;
  readonly showDone: boolean;
  readonly sections: readonly Section[];
  readonly rules?: SmartRules;
}

export interface ListGroup {
  readonly id: string;
  readonly name: string;
  readonly closed: boolean;
}

export interface RemindersPreferences {
  /** What is open: one of the places, or a list by its id. */
  readonly place: string;
  readonly sidebar: boolean;
  /** Where new ones go when no list is open. */
  readonly list: string;
  /** The minute of the day at which days without a time are told of. */
  readonly dayAt: number;
  /** Those with a time are in the calendar too. */
  readonly inCalendar: boolean;
}

export interface RemindersLibrary {
  readonly groups: readonly ListGroup[];
  readonly lists: readonly ReminderList[];
  readonly reminders: readonly Reminder[];
  readonly preferences: RemindersPreferences;
}

/** What is another in a library since it was saved last. What is left out is as it was. */
export interface RemindersChange {
  readonly groups?: readonly ListGroup[];
  readonly lists?: readonly ReminderList[];
  readonly reminders?: readonly Reminder[];
  readonly goneReminders?: readonly string[];
  readonly preferences?: RemindersPreferences;
}

export type RemindersRepository = Repository<RemindersLibrary, RemindersChange>;

/** The places that are always there. */
export const PLACES = ['today', 'scheduled', 'all', 'flagged', 'completed'] as const;
export type Place = (typeof PLACES)[number];
export const placeOf = (id: string): Place | undefined => PLACES.find((one) => one === id);

export const FIRST_LIST = 'reminders';
export const NEW_LIST: Omit<ReminderList, 'id' | 'name'> = {
  color: 'hueBlue',
  icon: 'list',
  group: null,
  groceries: false,
  look: 'list',
  sort: 'manual',
  showDone: false,
  sections: [],
};
export const NO_RULES: SmartRules = {
  all: true,
  tags: [],
  date: 'any',
  flagged: false,
  priorities: [],
  lists: [],
};
export const EMPTY_REMINDERS: RemindersLibrary = {
  groups: [],
  lists: [{ ...NEW_LIST, id: FIRST_LIST, name: 'Reminders' }],
  reminders: [],
  preferences: {
    place: 'today',
    sidebar: true,
    list: FIRST_LIST,
    dayAt: 9 * 60,
    inCalendar: true,
  },
};
