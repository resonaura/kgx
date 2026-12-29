/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readRule, writeRule } from '../../calendar/time/rule.js';
import { readWall } from '../../calendar/time/zone.js';
import {
  COLORS,
  DATES,
  EMPTY_REMINDERS,
  NEW_LIST,
  placeOf,
  PRIORITIES,
  SORTS,
  type ListGroup,
  type Reminder,
  type ReminderList,
  type RemindersLibrary,
  type SmartRules,
  type Spot,
} from './types.js';

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, or = ''): string => (typeof value === 'string' ? value : or);
const named = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const count = (value: unknown, or = 0): number => (isCount(value) ? value : or);
const texts = (value: unknown): readonly string[] =>
  list(value).flatMap((one) => (typeof one === 'string' && one !== '' ? [one] : []));

function readSpot(value: unknown): Spot | null {
  const { name, latitude, longitude, when } = fields(value);
  if (!isCount(latitude) || !isCount(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return {
    name: text(name),
    latitude,
    longitude,
    when: when === 'leaving' ? 'leaving' : 'arriving',
  };
}

/** Takes what is good of a saved reminder; the rule is kept in the words of calendar files. */
export function readReminder(value: unknown): Reminder | null {
  const saved = fields(value);
  const id = text(saved.id);
  if (id === '') return null;
  const due = typeof saved.due === 'string' && readWall(saved.due) !== null ? saved.due : null;
  const rule = due !== null && typeof saved.rule === 'string' ? readRule(saved.rule, null) : null;
  const image = named(saved.image);
  return {
    id,
    list: text(saved.list),
    section: named(saved.section),
    parent: named(saved.parent),
    order: count(saved.order),
    title: text(saved.title),
    notes: text(saved.notes),
    url: text(saved.url),
    due,
    ...(rule ? { rule } : {}),
    early: due !== null && isCount(saved.early) && saved.early > 0 ? saved.early : null,
    spot: readSpot(saved.spot),
    flagged: saved.flagged === true,
    priority: PRIORITIES.find((one) => one === saved.priority) ?? 0,
    tags: [...new Set(texts(saved.tags))],
    image: image?.startsWith('data:image/') ? image : null,
    done: isCount(saved.done) ? saved.done : null,
    created: count(saved.created),
    edited: count(saved.edited),
  };
}

/** A reminder as it is saved. */
export const plainReminder = (reminder: Reminder): Fields => ({
  ...reminder,
  ...(reminder.rule ? { rule: writeRule(reminder.rule, null, reminder.due?.length === 10) } : {}),
});

function readRules(value: unknown): SmartRules | null {
  if (typeof value !== 'object' || value === null) return null;
  const saved = fields(value);
  return {
    all: saved.all !== false,
    tags: texts(saved.tags),
    date: DATES.find((one) => one === saved.date) ?? 'any',
    flagged: saved.flagged === true,
    priorities: PRIORITIES.filter((one) => list(saved.priorities).includes(one)),
    lists: texts(saved.lists),
  };
}

export function readReminderList(value: unknown): readonly ReminderList[] {
  const saved = fields(value);
  const id = text(saved.id);
  // A list by the name of a place could never be opened.
  if (id === '' || placeOf(id)) return [];
  const rules = readRules(saved.rules);
  return [
    {
      id,
      name: text(saved.name, 'Reminders'),
      color: COLORS.find((one) => one === saved.color) ?? NEW_LIST.color,
      icon: named(saved.icon) ?? NEW_LIST.icon,
      group: named(saved.group),
      groceries: saved.groceries === true,
      look: saved.look === 'columns' ? 'columns' : 'list',
      sort: SORTS.find((one) => one === saved.sort) ?? 'manual',
      showDone: saved.showDone === true,
      sections: list(saved.sections).flatMap((one) => {
        const section = fields(one);
        return named(section.id) === null
          ? []
          : [{ id: text(section.id), name: text(section.name) }];
      }),
      ...(rules ? { rules } : {}),
    },
  ];
}

const readGroup = (value: unknown): readonly ListGroup[] => {
  const { id, name, closed } = fields(value);
  return named(id) === null ? [] : [{ id: text(id), name: text(name), closed: closed === true }];
};

/** Takes what is good of a saved library; null where the value is none. */
export function readReminders(value: unknown): RemindersLibrary | null {
  const saved = fields(value);
  if (!Array.isArray(saved.reminders)) return null;
  const groups = list(saved.groups).flatMap(readGroup);
  const inGroups = new Set(groups.map(({ id }) => id));
  const found = list(saved.lists)
    .flatMap(readReminderList)
    .map((one) => (one.group !== null && !inGroups.has(one.group) ? { ...one, group: null } : one));
  const lists = found.some(({ rules }) => !rules) ? found : [...EMPTY_REMINDERS.lists, ...found];
  const own = lists.filter(({ rules }) => !rules);
  const known = new Set(own.map(({ id }) => id));
  const first = own[0]?.id ?? '';
  const reminders = saved.reminders.flatMap((one) => {
    const reminder = readReminder(one);
    return reminder ? [known.has(reminder.list) ? reminder : { ...reminder, list: first }] : [];
  });
  const ids = new Set(reminders.filter(({ parent }) => parent === null).map(({ id }) => id));
  const preferences = fields(saved.preferences);
  const [place, chosen] = [text(preferences.place), text(preferences.list)];
  const { dayAt } = EMPTY_REMINDERS.preferences;
  return {
    groups,
    lists,
    reminders: reminders.map((one) =>
      one.parent !== null && !ids.has(one.parent) ? { ...one, parent: null } : one,
    ),
    preferences: {
      place: placeOf(place) || lists.some(({ id }) => id === place) ? place : 'today',
      sidebar: preferences.sidebar !== false,
      list: known.has(chosen) ? chosen : first,
      dayAt: Math.min(1439, Math.max(0, Math.round(count(preferences.dayAt, dayAt)))),
      inCalendar: preferences.inCalendar !== false,
    },
  };
}

export const writeReminders = (library: RemindersLibrary): string =>
  JSON.stringify({ ...library, reminders: library.reminders.map(plainReminder) });

export function readRemindersText(source: string): RemindersLibrary | null {
  try {
    return readReminders(JSON.parse(source));
  } catch {
    // The caller keeps the text, which another version may have written.
    return null;
  }
}
