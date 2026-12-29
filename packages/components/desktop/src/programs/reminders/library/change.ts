/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rule } from '../../calendar/time/rule.js';
import { newId } from '../../notes/text/types.js';
import { nextDue } from './due.js';
import { shelfOf } from './groceries.js';
import {
  type ListGroup,
  type Reminder,
  type ReminderList,
  type RemindersLibrary,
  type Section,
} from './types.js';

export type ReminderFields = Partial<Omit<Reminder, 'id' | 'created' | 'edited'>>;

export const listOf = (library: RemindersLibrary, id: string): ReminderList | undefined =>
  library.lists.find((one) => one.id === id);
export const reminderOf = (library: RemindersLibrary, id: string): Reminder | undefined =>
  library.reminders.find((one) => one.id === id);

/** The reminders with these ids, and the steps of them. */
function withSteps(library: RemindersLibrary, ids: ReadonlySet<string>): ReadonlySet<string> {
  const steps = library.reminders.filter(({ parent }) => parent !== null && ids.has(parent));
  return new Set([...ids, ...steps.map(({ id }) => id)]);
}

const each = (
  library: RemindersLibrary,
  ids: ReadonlySet<string>,
  change: (reminder: Reminder) => Reminder,
): RemindersLibrary => ({
  ...library,
  reminders: library.reminders.map((one) => (ids.has(one.id) ? change(one) : one)),
});

const EMPTY: Omit<Reminder, 'id' | 'list' | 'order' | 'created' | 'edited'> = {
  section: null,
  parent: null,
  title: '',
  notes: '',
  url: '',
  due: null,
  early: null,
  spot: null,
  flagged: false,
  priority: 0,
  tags: [],
  image: null,
  done: null,
};

const lastOrder = (library: RemindersLibrary, list: string): number =>
  library.reminders.reduce(
    (most, one) => (one.list === list ? Math.max(most, one.order) : most),
    0,
  );

/** The section that goods find by themselves, and the list with it. */
function shelved(
  library: RemindersLibrary,
  id: string,
  title: string,
): { readonly library: RemindersLibrary; readonly section: string | null } {
  const list = listOf(library, id);
  const section = list?.groceries ? shelfOf(title) : null;
  if (!list || section === null) return { library, section: null };
  if (list.sections.some((one) => one.id === section)) return { library, section };
  const sections = [...list.sections, { id: section, name: '' }];
  return { library: changeList(library, id, { sections }), section };
}

export function addReminder(
  before: RemindersLibrary,
  fields: ReminderFields & { readonly list: string },
  now: number,
): readonly [RemindersLibrary, string] {
  const id = newId();
  const { library, section } = shelved(before, fields.list, fields.title ?? '');
  const reminder: Reminder = {
    ...EMPTY,
    order: lastOrder(library, fields.list) + 1,
    ...fields,
    section: fields.section ?? section,
    id,
    created: now,
    edited: now,
  };
  return [{ ...library, reminders: [...library.reminders, reminder] }, id];
}

export function changeReminders(
  library: RemindersLibrary,
  ids: readonly string[],
  fields: ReminderFields,
  now: number,
): RemindersLibrary {
  const known = new Set(ids);
  const next = each(library, known, (one) => {
    const { rule, ...other } = { ...one, ...fields, edited: now };
    // What has no day does not come again, and rings at no time before it.
    if (other.due === null) return { ...other, early: null };
    return rule ? { ...other, rule } : other;
  });
  if (fields.list === undefined) return next;
  const { list } = fields;
  return each(next, withSteps(library, known), (one) => ({ ...one, list }));
}

export const repeatReminder = (
  library: RemindersLibrary,
  id: string,
  rule: Rule | undefined,
  now: number,
): RemindersLibrary =>
  each(library, new Set([id]), ({ rule: _rule, ...once }) => ({
    ...once,
    ...(rule && once.due !== null ? { rule } : {}),
    edited: now,
  }));

/** One that comes again leaves a done one behind and goes to its next time. */
export function finish(
  library: RemindersLibrary,
  id: string,
  now: number,
  wall: number,
): RemindersLibrary {
  const reminder = reminderOf(library, id);
  if (!reminder || reminder.done !== null) return library;
  const next = nextDue(reminder, wall);
  if (next) {
    const { rule: _rule, ...once } = reminder;
    const past: Reminder = { ...once, id: newId(), done: now, edited: now };
    const moved = each(library, new Set([id]), (one) => ({ ...one, ...next, edited: now }));
    // Its steps begin anew with it.
    const again = each(
      moved,
      new Set(moved.reminders.filter(({ parent }) => parent === id).map((one) => one.id)),
      (one) => ({ ...one, done: null }),
    );
    return { ...again, reminders: [...again.reminders, past] };
  }
  return each(library, withSteps(library, new Set([id])), (one) =>
    one.done === null ? { ...one, done: now, edited: now } : one,
  );
}

export function reopen(library: RemindersLibrary, id: string, now: number): RemindersLibrary {
  const reminder = reminderOf(library, id);
  if (!reminder) return library;
  // A step that is to be done keeps what it belongs to from being done.
  const ids = new Set(reminder.parent === null ? [id] : [id, reminder.parent]);
  return each(library, ids, (one) => ({ ...one, done: null, edited: now }));
}

export function removeReminders(
  library: RemindersLibrary,
  ids: readonly string[],
): RemindersLibrary {
  const gone = withSteps(library, new Set(ids));
  return { ...library, reminders: library.reminders.filter(({ id }) => !gone.has(id)) };
}

/** Where something is put: before another reminder, or at the end of a section. */
export interface Spotted {
  readonly list: string;
  readonly section: string | null;
  readonly before: string | null;
}

/** Puts reminders in a place of a list, in the order in which they are given. */
export function moveReminders(
  library: RemindersLibrary,
  ids: readonly string[],
  { list, section, before }: Spotted,
  now: number,
): RemindersLibrary {
  const moving = new Set(ids);
  const own = ids.flatMap((id) => reminderOf(library, id) ?? []);
  if (own.length === 0 || (before !== null && moving.has(before))) return library;
  const beside = library.reminders
    .filter((one) => one.list === list && one.parent === null && !moving.has(one.id))
    .toSorted((a, b) => a.order - b.order);
  const at = before === null ? beside.length : beside.findIndex(({ id }) => id === before);
  const row = beside.toSpliced(at < 0 ? beside.length : at, 0, ...own);
  const order = new Map(row.map(({ id }, index) => [id, index + 1]));
  const next: RemindersLibrary = {
    ...library,
    reminders: library.reminders.map((one) => {
      const place = order.get(one.id);
      if (place === undefined) return one;
      if (!moving.has(one.id)) return one.order === place ? one : { ...one, order: place };
      return { ...one, list, section, parent: null, order: place, edited: now };
    }),
  };
  return each(next, withSteps(library, moving), (one) => ({ ...one, list }));
}

/** Makes a reminder a step of the one above it, or a reminder of its own again. */
export function indent(
  library: RemindersLibrary,
  id: string,
  under: string | null,
  now: number,
): RemindersLibrary {
  const reminder = reminderOf(library, id);
  const above = under === null ? undefined : reminderOf(library, under);
  if (!reminder || reminder.parent === under || id === under) return library;
  // Steps are one deep: those of one that becomes a step go with it to the same parent.
  const parent = above ? (above.parent ?? above.id) : null;
  const ids = parent === null ? new Set([id]) : withSteps(library, new Set([id]));
  return each(library, ids, (one) => ({
    ...one,
    parent,
    section: above ? above.section : one.section,
    list: above ? above.list : one.list,
    edited: now,
  }));
}

// Lists

export function changeList(
  library: RemindersLibrary,
  id: string,
  fields: Partial<Omit<ReminderList, 'id'>>,
): RemindersLibrary {
  return {
    ...library,
    lists: library.lists.map((one) => (one.id === id ? { ...one, ...fields } : one)),
  };
}

export function addList(
  library: RemindersLibrary,
  fields: Omit<ReminderList, 'id'>,
): readonly [RemindersLibrary, string] {
  const id = newId();
  return [{ ...library, lists: [...library.lists, { ...fields, id }] }, id];
}

/** Sorts the goods of a list onto the shelves of a shop. */
export function shelve(library: RemindersLibrary, id: string, now: number): RemindersLibrary {
  let next = library;
  for (const one of library.reminders) {
    if (one.list !== id || one.parent !== null || one.section !== null) continue;
    const found = shelved(next, id, one.title);
    if (found.section !== null)
      next = changeReminders(found.library, [one.id], { section: found.section }, now);
  }
  return next;
}

/** Removes a list with what is in it. One list for reminders always stays. */
export function removeList(library: RemindersLibrary, id: string): RemindersLibrary {
  const lists = library.lists.filter((one) => one.id !== id);
  const [first] = lists.filter(({ rules }) => !rules);
  if (!first) return library;
  const { preferences } = library;
  return {
    ...library,
    lists,
    reminders: library.reminders.filter(({ list }) => list !== id),
    preferences: {
      ...preferences,
      place: preferences.place === id ? 'today' : preferences.place,
      list: preferences.list === id ? first.id : preferences.list,
    },
  };
}

export function moveList(
  library: RemindersLibrary,
  id: string,
  before: string | null,
  group: string | null,
): RemindersLibrary {
  const list = listOf(library, id);
  if (!list || before === id) return library;
  const others = library.lists.filter((one) => one.id !== id);
  const at = before === null ? -1 : others.findIndex((one) => one.id === before);
  return {
    ...library,
    lists: others.toSpliced(at < 0 ? others.length : at, 0, { ...list, group }),
  };
}

export const addGroup = (library: RemindersLibrary, name: string): RemindersLibrary => ({
  ...library,
  groups: [...library.groups, { id: newId(), name, closed: false }],
});
export const changeGroup = (
  library: RemindersLibrary,
  id: string,
  fields: Partial<Omit<ListGroup, 'id'>>,
): RemindersLibrary => ({
  ...library,
  groups: library.groups.map((one) => (one.id === id ? { ...one, ...fields } : one)),
});
/** Its lists stay, outside of any group. */
export const removeGroup = (library: RemindersLibrary, id: string): RemindersLibrary => ({
  ...library,
  groups: library.groups.filter((one) => one.id !== id),
  lists: library.lists.map((one) => (one.group === id ? { ...one, group: null } : one)),
});

// Sections

export const addSection = (
  library: RemindersLibrary,
  list: string,
  name: string,
): RemindersLibrary => {
  const section: Section = { id: newId(), name };
  const sections = listOf(library, list)?.sections ?? [];
  return changeList(library, list, { sections: [...sections, section] });
};
export const renameSection = (
  library: RemindersLibrary,
  list: string,
  id: string,
  name: string,
): RemindersLibrary =>
  changeList(library, list, {
    sections: (listOf(library, list)?.sections ?? []).map((one) =>
      one.id === id ? { ...one, name } : one,
    ),
  });
/** What was in it stays in the list. */
export const removeSection = (
  library: RemindersLibrary,
  list: string,
  id: string,
): RemindersLibrary => ({
  ...changeList(library, list, {
    sections: (listOf(library, list)?.sections ?? []).filter((one) => one.id !== id),
  }),
  reminders: library.reminders.map((one) =>
    one.list === list && one.section === id ? { ...one, section: null } : one,
  ),
});
