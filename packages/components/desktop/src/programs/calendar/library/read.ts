/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readRule, writeRule } from '../time/rule.js';
import { isZone, readWall } from '../time/zone.js';
import {
  COLORS,
  EMPTY_CALENDAR,
  STATUSES,
  VIEWS,
  type CalendarEvent,
  type CalendarLibrary,
  type CalendarList,
  type Changed,
  type Happening,
} from './types.js';

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, or = ''): string => (typeof value === 'string' ? value : or);
const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const texts = (value: unknown): readonly string[] =>
  list(value).flatMap((one) => (typeof one === 'string' ? [one] : []));
const walls = (value: unknown): readonly string[] =>
  texts(value).filter((one) => readWall(one) !== null);

function readHappening(value: Fields): Happening | null {
  const [start, end] = [text(value.start), text(value.end)];
  const [from, to] = [readWall(start), readWall(end)];
  if (from === null || to === null) return null;
  return {
    title: text(value.title),
    place: text(value.place),
    text: text(value.text),
    url: text(value.url),
    start,
    end: to < from ? start : end,
    allDay: start.length === 10,
    status: STATUSES.find((status) => status === value.status) ?? 'confirmed',
    alarms: list(value.alarms).map(count),
  };
}

/** Takes what is good of a saved event; the rule is kept in the words of calendar files. */
export function readEvent(value: unknown): CalendarEvent | null {
  const saved = fields(value);
  const what = readHappening(saved);
  const id = text(saved.id);
  if (!what || id === '') return null;
  const zone = typeof saved.zone === 'string' && isZone(saved.zone) ? saved.zone : null;
  const rule = typeof saved.rule === 'string' ? readRule(saved.rule, zone) : null;
  return {
    ...what,
    id,
    calendar: text(saved.calendar),
    zone,
    ...(rule ? { rule } : {}),
    extra: walls(saved.extra),
    except: walls(saved.except),
    changed: list(saved.changed).flatMap((one): Changed[] => {
      const other = readHappening(fields(one));
      const at = text(fields(one).at);
      return other && readWall(at) !== null ? [{ ...other, at }] : [];
    }),
    created: count(saved.created),
    edited: count(saved.edited),
    rest: texts(saved.rest),
    ...(typeof saved.remoteHref === 'string' && saved.remoteHref !== ''
      ? { remoteHref: saved.remoteHref }
      : {}),
    ...(typeof saved.etag === 'string' && saved.etag !== '' ? { etag: saved.etag } : {}),
    ...(saved.readOnly === true ? { readOnly: true } : {}),
  };
}

/** An event as it is saved. */
export const plainEvent = (event: CalendarEvent): Fields => ({
  ...event,
  ...(event.rule ? { rule: writeRule(event.rule, event.zone, event.allDay) } : {}),
});

function readList(value: unknown): readonly CalendarList[] {
  const saved = fields(value);
  const id = text(saved.id);
  if (id === '') return [];
  const color = COLORS.find((one) => one === saved.color) ?? 'hueBlue';
  return [{ id, name: text(saved.name, 'Calendar'), color, hidden: saved.hidden === true }];
}

/** Takes what is good of a saved library; null where the value is none. */
export function readCalendar(value: unknown): CalendarLibrary | null {
  const saved = fields(value);
  if (!Array.isArray(saved.events)) return null;
  const found = list(saved.lists).flatMap(readList);
  const lists = found.length > 0 ? found : EMPTY_CALENDAR.lists;
  const known = new Set(lists.map(({ id }) => id));
  const first = lists[0]?.id ?? '';
  const preferences = fields(saved.preferences);
  const chosen = text(preferences.calendar);
  return {
    lists,
    events: saved.events.flatMap((one) => {
      const event = readEvent(one);
      return event ? [known.has(event.calendar) ? event : { ...event, calendar: first }] : [];
    }),
    preferences: {
      view: VIEWS.find((view) => view === preferences.view) ?? 'week',
      sidebar: preferences.sidebar !== false,
      calendar: known.has(chosen) ? chosen : first,
    },
  };
}

export const writeCalendar = (library: CalendarLibrary): string =>
  JSON.stringify({ ...library, events: library.events.map(plainEvent) });

export function readCalendarText(source: string): CalendarLibrary | null {
  try {
    return readCalendar(JSON.parse(source));
  } catch {
    // The caller keeps the text, which another version may have written.
    return null;
  }
}
