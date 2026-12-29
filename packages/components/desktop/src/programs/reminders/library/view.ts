/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../../locale/messages.js';
import { DAY, dayOf, HOUR } from '../../calendar/time/zone.js';
import { listOf } from './change.js';
import { isDay, isOverdue, wallOf } from './due.js';
import { byShelf } from './groceries.js';
import {
  placeOf,
  type Reminder,
  type ReminderList,
  type RemindersLibrary,
  type SmartRules,
  type Sort,
} from './types.js';

/** What of a library is looked at. */
export interface Asked {
  /** One of the places, or the id of a list. */
  readonly place: string;
  readonly query: string;
  /** Tags that a reminder has all of. */
  readonly tags: readonly string[];
  /** The time on the wall. */
  readonly now: number;
  /** Those that were done a moment ago, which are still seen. */
  readonly leaving?: ReadonlySet<string>;
}

/** Reminders under one heading. */
export interface Part {
  readonly id: string;
  /** What it is: a day, a list, a section of one, or something with a name of its own. */
  readonly head:
    | { readonly kind: 'none' }
    | { readonly kind: 'day'; readonly wall: number }
    | { readonly kind: 'month'; readonly wall: number }
    | { readonly kind: 'list'; readonly list: ReminderList }
    | { readonly kind: 'section'; readonly name: string }
    | { readonly kind: 'word'; readonly word: Message };
  readonly reminders: readonly Reminder[];
}

const has = (all: boolean, given: readonly string[], tags: readonly string[]): boolean =>
  all ? given.every((tag) => tags.includes(tag)) : given.some((tag) => tags.includes(tag));

/** Whether a reminder belongs to a list that fills itself. */
export function fits(rules: SmartRules, reminder: Reminder, now: number): boolean {
  const wall = wallOf(reminder);
  const today = dayOf(now);
  const tests: boolean[] = [];
  if (rules.tags.length > 0) tests.push(has(rules.all, rules.tags, reminder.tags));
  if (rules.flagged) tests.push(reminder.flagged);
  if (rules.priorities.length > 0) tests.push(rules.priorities.includes(reminder.priority));
  if (rules.lists.length > 0) tests.push(rules.lists.includes(reminder.list));
  if (rules.date === 'none') tests.push(wall === null);
  if (rules.date === 'today') tests.push(wall !== null && dayOf(wall) === today);
  if (rules.date === 'overdue') tests.push(isOverdue(reminder, now));
  if (rules.date === 'week') tests.push(wall !== null && wall >= today && wall < today + 7 * DAY);
  if (tests.length === 0) return false;
  return rules.all ? tests.every(Boolean) : tests.some(Boolean);
}

/** Whether it is in a place, done or not. */
function isIn(library: RemindersLibrary, place: string, reminder: Reminder, now: number): boolean {
  const wall = wallOf(reminder);
  switch (placeOf(place)) {
    case 'today':
      return wall !== null && wall < dayOf(now) + DAY;
    case 'scheduled':
      return wall !== null;
    case 'flagged':
      return reminder.flagged;
    case 'all':
    case 'completed':
      return true;
    default: {
      const rules = listOf(library, place)?.rules;
      return rules ? fits(rules, reminder, now) : reminder.list === place;
    }
  }
}

const words = ({ title, notes, url, tags }: Reminder): string =>
  [title, notes, url, ...tags.map((tag) => `#${tag}`)].join('\n').toLocaleLowerCase();

/** All that is seen in a place, in no order. */
export function shownIn(library: RemindersLibrary, asked: Asked): readonly Reminder[] {
  const { place, query, tags, now, leaving } = asked;
  const sought = query.trim().toLocaleLowerCase();
  if (sought !== '') {
    const all = sought.split(/\s+/);
    return library.reminders.filter((one) => all.every((word) => words(one).includes(word)));
  }
  const done = place === 'completed';
  const showDone = placeOf(place) === undefined && listOf(library, place)?.showDone === true;
  return library.reminders.filter((one) => {
    if (tags.length > 0 && !has(true, tags, one.tags)) return false;
    // With tags chosen it is looked in all lists.
    const inside = tags.length > 0 ? true : isIn(library, place, one, now);
    if (!inside) return false;
    if (done) return one.done !== null;
    return one.done === null || showDone || leaving?.has(one.id) === true;
  });
}

export const countIn = (library: RemindersLibrary, place: string, now: number): number =>
  shownIn(library, { place, query: '', tags: [], now }).filter(
    ({ done }) => done === null || place === 'completed',
  ).length;

const BY: Readonly<Record<Sort, (a: Reminder, b: Reminder) => number>> = {
  manual: (a, b) => a.order - b.order,
  due: (a, b) => (wallOf(a) ?? Infinity) - (wallOf(b) ?? Infinity) || a.order - b.order,
  created: (a, b) => a.created - b.created,
  priority: (a, b) => b.priority - a.priority || a.order - b.order,
  title: (a, b) => a.title.localeCompare(b.title),
};
/** Infinity from itself is no number, which sorts nothing. */
const sorted = (all: readonly Reminder[], by: Sort): readonly Reminder[] =>
  all.toSorted((a, b) => {
    const order = BY[by](a, b);
    return Number.isNaN(order) ? a.order - b.order : order;
  });

/** Those with the same key together, in the order in which the keys come. */
function groupsOf<Item, Key>(
  all: readonly Item[],
  keyOf: (item: Item) => Key,
): ReadonlyMap<Key, readonly Item[]> {
  const groups = new Map<Key, Item[]>();
  for (const item of all) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/** Steps right after what they belong to; one whose reminder is elsewhere stands by itself. */
function nested(all: readonly Reminder[]): readonly Reminder[] {
  const here = new Set(all.map(({ id }) => id));
  const steps = groupsOf(all, ({ parent }) => parent ?? '');
  return all
    .filter(({ parent }) => parent === null || !here.has(parent))
    .flatMap((one) => [one, ...(steps.get(one.id) ?? []).toSorted((a, b) => a.order - b.order)]);
}

const part = (id: string, head: Part['head'], reminders: readonly Reminder[]): readonly Part[] =>
  reminders.length > 0 ? [{ id, head, reminders: nested(reminders) }] : [];

function byDay(all: readonly Reminder[], now: number): readonly Part[] {
  const today = dayOf(now);
  const near = today + 7 * DAY;
  const timed = all.flatMap((one) => {
    const wall = wallOf(one);
    return wall === null ? [] : [{ one, wall }];
  });
  const headOf = (wall: number): Part['head'] => {
    if (wall < today) return { kind: 'word', word: 'Overdue' };
    if (wall < near) return { kind: 'day', wall: dayOf(wall) };
    const date = new Date(wall);
    return { kind: 'month', wall: Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) };
  };
  const parts = groupsOf(
    timed.toSorted((a, b) => a.wall - b.wall),
    ({ wall }) => {
      const head = headOf(wall);
      return `${head.kind} ${'wall' in head ? head.wall : ''}`;
    },
  );
  return [...parts].flatMap(([id, [first, ...rest]]) =>
    first
      ? part(
          id,
          headOf(first.wall),
          sorted(
            [first, ...rest].map(({ one }) => one),
            'due',
          ),
        )
      : [],
  );
}

function byHours(all: readonly Reminder[], now: number): readonly Part[] {
  const today = dayOf(now);
  const wordOf = (one: Reminder): Message => {
    const wall = wallOf(one) ?? today;
    if (wall < today) return 'Overdue';
    if (one.due !== null && isDay(one.due)) return 'All day';
    const hour = (wall - today) / HOUR;
    return hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Tonight';
  };
  const parts = groupsOf(all, wordOf);
  const words: readonly Message[] = ['Overdue', 'All day', 'Morning', 'Afternoon', 'Tonight'];
  return words.flatMap((word) =>
    part(word, { kind: 'word', word }, sorted(parts.get(word) ?? [], 'due')),
  );
}

function byDone(all: readonly Reminder[], now: number, moment: number): readonly Part[] {
  const today = moment - (now - dayOf(now));
  const spans: readonly (readonly [Message, number])[] = [
    ['Today', today],
    ['Previous 7 Days', today - 7 * DAY],
    ['Previous 30 Days', today - 30 * DAY],
    ['Earlier', -Infinity],
  ];
  const parts = groupsOf(
    all.toSorted((a, b) => (b.done ?? 0) - (a.done ?? 0)),
    ({ done }) => spans.find(([, from]) => (done ?? 0) >= from)?.[0] ?? 'Earlier',
  );
  return [...parts].map(([word, reminders]) => ({
    id: word,
    head: { kind: 'word', word },
    reminders,
  }));
}

const byList = (library: RemindersLibrary, all: readonly Reminder[]): readonly Part[] =>
  library.lists.flatMap((list) =>
    part(
      list.id,
      { kind: 'list', list },
      sorted(
        all.filter((one) => one.list === list.id),
        list.sort,
      ),
    ),
  );

/** The sections of a list. Those with nothing in them are there too, to put something in. */
export function sectionsOf(list: ReminderList, all: readonly Reminder[]): readonly Part[] {
  const sections = list.groceries
    ? list.sections.toSorted((a, b) => byShelf(a.id, b.id))
    : list.sections;
  const known = new Set(sections.map(({ id }) => id));
  const parts = sections.map((section): Part => ({
    id: section.id,
    head: { kind: 'section', name: section.name },
    reminders: nested(
      sorted(
        all.filter((one) => one.section === section.id),
        list.sort,
      ),
    ),
  }));
  const loose = all.filter(({ section }) => section === null || !known.has(section));
  return [
    { id: '', head: { kind: 'none' }, reminders: nested(sorted(loose, list.sort)) },
    ...parts,
  ];
}

/** What is seen in a place, under its headings. `moment` is now, not on a wall. */
export function partsOf(library: RemindersLibrary, asked: Asked, moment: number): readonly Part[] {
  const all = shownIn(library, asked);
  if (asked.query.trim() !== '' || asked.tags.length > 0) return byList(library, all);
  switch (placeOf(asked.place)) {
    case 'today':
      return byHours(all, asked.now);
    case 'scheduled':
      return byDay(all, asked.now);
    case 'completed':
      return byDone(all, asked.now, moment);
    case 'all':
    case 'flagged':
      return byList(library, all);
    default: {
      const list = listOf(library, asked.place);
      if (!list) return [];
      return list.rules ? byList(library, all) : sectionsOf(list, all);
    }
  }
}

/** The tags of all that is not done, with the most used first. */
export function allTags(library: RemindersLibrary): readonly string[] {
  const counts = new Map<string, number>();
  for (const { tags, done } of library.reminders)
    if (done === null) for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag]) => tag);
}
