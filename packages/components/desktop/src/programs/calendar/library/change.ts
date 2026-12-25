/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rule } from '../time/rule.js';
import { repeated } from '../time/repeat.js';
import { momentOf, readWall, wallAt, writeDay, writeWall, DAY } from '../time/zone.js';
import { newId } from '../../notes/text/types.js';
import { endAfter, isRepeated, lengthOf, stamp, type Occurrence } from './occur.js';
import type {
  CalendarEvent,
  CalendarLibrary,
  CalendarList,
  Changed,
  Color,
  Happening,
} from './types.js';
import { FIRST_LIST } from './types.js';

/** Which times of a repeated event a change is for. */
export type Scope = 'this' | 'following' | 'all';

/** What the person can write of an event. */
export interface Draft extends Happening {
  readonly calendar: string;
  readonly zone: string | null;
  readonly rule?: Rule;
}

const wallOf = (text: string): number => readWall(text) ?? 0;

const withEvents = (
  library: CalendarLibrary,
  id: string,
  next: readonly CalendarEvent[],
): CalendarLibrary => ({
  ...library,
  events: library.events.flatMap((event) => (event.id === id ? next : [event])),
});

const happening = (what: Happening): Happening => {
  const { title, place, text, url, start, end, allDay, status, alarms } = what;
  return { title, place, text, url, start, end, allDay, status, alarms };
};

export const draftOf = (event: CalendarEvent, what: Happening = event): Draft => ({
  ...happening(what),
  calendar: event.calendar,
  zone: event.zone,
  ...(event.rule ? { rule: event.rule } : {}),
});

export function addEvent(
  library: CalendarLibrary,
  draft: Draft,
  now: number,
): readonly [CalendarLibrary, string] {
  const id = newId();
  const event: CalendarEvent = {
    ...draft,
    id,
    extra: [],
    except: [],
    changed: [],
    created: now,
    edited: now,
    rest: [],
  };
  return [{ ...library, events: [...library.events, event] }, id];
}

/** The times of a rule before one of them, and how many there are. */
function before(event: CalendarEvent, at: string): number {
  let count = 0;
  if (event.rule)
    for (const wall of repeated(wallOf(event.start), event.rule)) {
      if (wall >= wallOf(at)) break;
      count += 1;
    }
  return count;
}

/** The event up to a time, without it. */
function endedBefore(event: CalendarEvent, at: string, now: number): CalendarEvent | null {
  const limit = wallOf(at);
  if (limit <= wallOf(event.start)) return null;
  const earlier = (text: string): boolean => wallOf(text) < limit;
  const { rule, ...rest } = event;
  const { count: _count, ...open } = rule ?? { every: 'daily', interval: 1, weekStart: 1 };
  const until = event.allDay ? writeDay(limit - DAY) : writeWall(limit - 1000);
  return {
    ...rest,
    ...(rule ? { rule: { ...open, until } } : {}),
    extra: event.extra.filter(earlier),
    except: event.except.filter(earlier),
    changed: event.changed.filter((one) => earlier(one.at)),
    edited: now,
  };
}

/** Moves a wall time by the same step on the wall as another one was moved. */
const moved = (text: string, from: string, to: string, allDay: boolean): string =>
  stamp(wallOf(text) + wallOf(to) - wallOf(from), allDay);

/**
 * A repeated event with another time. What was said of single times moves along where the event
 * only begins at another hour; with another rule or other days those times are no more.
 */
function retimed(event: CalendarEvent, draft: Draft, now: number): CalendarEvent {
  const { rule: _rule, ...rest } = event;
  const same =
    JSON.stringify(event.rule) === JSON.stringify(draft.rule) &&
    event.allDay === draft.allDay &&
    event.zone === draft.zone &&
    event.start.slice(0, 10) === draft.start.slice(0, 10);
  const shift = (text: string): string => moved(text, event.start, draft.start, draft.allDay);
  const timed = same && event.start === draft.start && event.end === draft.end;
  return {
    ...rest,
    ...draft,
    extra: same ? event.extra.map(shift) : [],
    except: same ? event.except.map(shift) : [],
    changed: same
      ? event.changed.map((one) => ({
          ...one,
          at: shift(one.at),
          ...(timed ? {} : { start: shift(one.start), end: shift(one.end) }),
        }))
      : [],
    edited: now,
  };
}

/** The first time of the event as it would be when this time of it is as the draft has it. */
function wholeDraft(event: CalendarEvent, at: string, draft: Draft): Draft {
  if (event.allDay !== draft.allDay) return draft;
  const start = moved(event.start, at, draft.start, draft.allDay);
  const length = lengthOf(draft, draft.zone);
  const end = stamp(
    endAfter(wallOf(start), length, draft.allDay ? null : draft.zone),
    draft.allDay,
  );
  return { ...draft, start, end };
}

/** Another day of the week for a rule that names its day moves the day in the rule as well. */
function turnedRule(event: CalendarEvent, at: string, draft: Draft): Draft {
  const { rule } = draft;
  const step = Math.round((wallOf(draft.start.slice(0, 10)) - wallOf(at.slice(0, 10))) / DAY);
  if (!rule || step === 0 || JSON.stringify(rule) !== JSON.stringify(event.rule)) return draft;
  if (rule.every === 'weekly' && rule.days) {
    const day = new Date(wallOf(at)).getUTCDay();
    const days = rule.days.map((one) =>
      one.day === day ? { ...one, day: (((day + step) % 7) + 7) % 7 } : one,
    );
    return { ...draft, rule: { ...rule, days } };
  }
  return draft;
}

/** Writes what the person changed at one time of an event. */
export function changeEvent(
  library: CalendarLibrary,
  { event, at }: Pick<Occurrence, 'event' | 'at'>,
  written: Draft,
  scope: Scope,
  now: number,
): CalendarLibrary {
  if (!isRepeated(event)) return withEvents(library, event.id, [retimed(event, written, now)]);
  if (scope === 'this') {
    const one: Changed = { ...happening(written), at };
    const changed = [...event.changed.filter((other) => other.at !== at), one];
    return withEvents(library, event.id, [{ ...event, changed, edited: now }]);
  }
  const draft = turnedRule(event, at, written);
  const earlier = scope === 'following' ? endedBefore(event, at, now) : null;
  if (!earlier) {
    return withEvents(library, event.id, [retimed(event, wholeDraft(event, at, draft), now)]);
  }
  const { rule } = draft;
  const count = rule?.count === undefined ? undefined : rule.count - before(event, at);
  const later = (text: string): boolean => wallOf(text) >= wallOf(at);
  const { rule: _rule, ...rest } = event;
  // The rest is an event of its own that began here, and then it is changed as a whole.
  const start = {
    ...rest,
    ...(event.rule
      ? { rule: { ...event.rule, ...(count === undefined ? {} : { count: Math.max(1, count) }) } }
      : {}),
    id: newId(),
    start: at,
    end: stamp(
      endAfter(wallOf(at), lengthOf(event, event.zone), event.allDay ? null : event.zone),
      event.allDay,
    ),
    extra: event.extra.filter(later),
    except: event.except.filter(later),
    changed: event.changed.filter((one) => later(one.at)),
    created: now,
  };
  const next = {
    ...draft,
    ...(rule
      ? { rule: { ...rule, ...(count === undefined ? {} : { count: Math.max(1, count) }) } }
      : {}),
  };
  return withEvents(library, event.id, [earlier, retimed(start, next, now)]);
}

export function removeEvent(
  library: CalendarLibrary,
  { event, at }: Pick<Occurrence, 'event' | 'at'>,
  scope: Scope,
  now: number,
): CalendarLibrary {
  if (!isRepeated(event) || scope === 'all') return withEvents(library, event.id, []);
  if (scope === 'following') {
    const earlier = endedBefore(event, at, now);
    return withEvents(library, event.id, earlier ? [earlier] : []);
  }
  return withEvents(library, event.id, [
    {
      ...event,
      except: [...event.except.filter((one) => one !== at), at],
      changed: event.changed.filter((one) => one.at !== at),
      edited: now,
    },
  ]);
}

/** A draft at another time on the wall of the person, which may be in another zone. */
export function placed(
  draft: Draft,
  start: number,
  end: number,
  allDay: boolean,
  zone: string,
): Draft {
  const own = draft.zone;
  // A whole day has no zone, so what comes from there gets that of the person.
  const next = allDay ? null : draft.allDay ? zone : own;
  const wall = (time: number): string =>
    stamp(
      allDay || next === null || next === zone ? time : wallAt(momentOf(time, zone), next),
      allDay,
    );
  return { ...draft, allDay, zone: next, start: wall(start), end: wall(end) };
}

// The lists

export function addList(
  library: CalendarLibrary,
  name: string,
  color: Color,
): readonly [CalendarLibrary, string] {
  const id = newId();
  const list: CalendarList = { id, name: name.trim() || 'New Calendar', color, hidden: false };
  return [{ ...library, lists: [...library.lists, list] }, id];
}

export const changeList = (
  library: CalendarLibrary,
  id: string,
  change: Partial<Omit<CalendarList, 'id'>>,
): CalendarLibrary => ({
  ...library,
  lists: library.lists.map((list) => (list.id === id ? { ...list, ...change } : list)),
});

/** Removes a list with its events. One always stays, so that there is a place for new ones. */
export function removeList(library: CalendarLibrary, id: string): CalendarLibrary {
  const lists = library.lists.filter((list) => list.id !== id);
  const [first] = lists;
  if (!first || lists.length === library.lists.length) return library;
  const { preferences } = library;
  return {
    lists,
    events: library.events.filter(({ calendar }) => calendar !== id),
    preferences: preferences.calendar === id ? { ...preferences, calendar: first.id } : preferences,
  };
}

/** Takes events from a file. One that is there already is replaced, unless it is newer here. */
export function takeEvents(
  library: CalendarLibrary,
  events: readonly CalendarEvent[],
  calendar: string,
): CalendarLibrary {
  const known = new Map(library.events.map((event) => [event.id, event]));
  for (const event of events) {
    const old = known.get(event.id);
    if (old && old.edited > event.edited) continue;
    known.set(event.id, { ...event, calendar: old?.calendar ?? calendar });
  }
  return { ...library, events: [...known.values()] };
}

export const listOf = (library: CalendarLibrary, id: string): CalendarList | undefined =>
  library.lists.find((list) => list.id === id) ??
  library.lists.find((list) => list.id === FIRST_LIST) ??
  library.lists[0];
