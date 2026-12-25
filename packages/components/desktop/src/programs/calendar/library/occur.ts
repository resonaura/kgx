/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { repeated } from '../time/repeat.js';
import { DAY, momentOf, readWall, wallAt, writeDay, writeWall } from '../time/zone.js';
import type { CalendarEvent, Happening } from './types.js';

/** One time of an event, on the wall of the person who looks. */
export interface Occurrence {
  readonly event: CalendarEvent;
  /** When the rule has it, in the zone of the event. It names this one among the others. */
  readonly at: string;
  readonly what: Happening;
  readonly start: number;
  readonly end: number;
}

/** More than this nobody can look at. */
const MOST = 5000;

export const stamp = (wall: number, allDay: boolean): string =>
  allDay ? writeDay(wall) : writeWall(wall);

const wallOf = (text: string): number => readWall(text) ?? 0;

/** From the wall of an event to that of the person. Whole days are the same on every wall. */
const shown = (wall: number, event: CalendarEvent, allDay: boolean, zone: string): number =>
  allDay || event.zone === null || event.zone === zone
    ? wall
    : wallAt(momentOf(wall, event.zone), zone);

/** How long it lasts. An hour is an hour, also in the night when the clocks change. */
export function lengthOf({ start, end, allDay }: Happening, zone: string | null): number {
  const [from, to] = [wallOf(start), wallOf(end)];
  if (allDay || zone === null) return Math.max(0, to - from);
  return Math.max(0, momentOf(to, zone) - momentOf(from, zone));
}

/** The end of something that begins at another time but lasts as long. */
export const endAfter = (start: number, length: number, zone: string | null): number =>
  zone === null ? start + length : wallAt(momentOf(start, zone) + length, zone);

/** All times of an event that touch the time between two walls of the person. */
export function occurrences(
  event: CalendarEvent,
  from: number,
  to: number,
  zone: string,
): readonly Occurrence[] {
  const { rule, allDay, except, changed } = event;
  const length = lengthOf(event, event.zone);
  const found: Occurrence[] = [];
  const add = (what: Happening, at: string): void => {
    const start = shown(wallOf(what.start), event, what.allDay, zone);
    const end = shown(wallOf(what.end), event, what.allDay, zone);
    // Something without a length is there at its moment.
    if (start < to && (end > from || start >= from)) found.push({ event, at, what, start, end });
  };
  const other = new Set([...except, ...changed.map(({ at }) => at)]);
  const plain = (wall: number): void => {
    const at = stamp(wall, allDay);
    if (other.has(at)) return;
    other.add(at);
    const end = stamp(endAfter(wall, length, allDay ? null : event.zone), allDay);
    add({ ...event, start: at, end }, at);
  };
  // Zones are not further apart than a day and two hours.
  const [first, last] = [from - length - 2 * DAY, to + 2 * DAY];
  if (rule) {
    for (const wall of repeated(wallOf(event.start), rule, first)) {
      if (wall >= last || found.length >= MOST) break;
      if (wall >= first) plain(wall);
    }
  } else plain(wallOf(event.start));
  for (const extra of event.extra) plain(wallOf(extra));
  for (const one of changed) add(one, one.at);
  return found;
}

export const isRepeated = ({ rule, extra }: CalendarEvent): boolean =>
  rule !== undefined || extra.length > 0;

/** All that is shown between two walls, in the order of time. */
export const allOccurrences = (
  events: readonly CalendarEvent[],
  from: number,
  to: number,
  zone: string,
): readonly Occurrence[] =>
  events
    .flatMap((event) => occurrences(event, from, to, zone))
    .toSorted((a, b) => a.start - b.start || b.end - a.end);

/** The moments when the person is to be told of something, after `from` and up to `to`. */
export function alarmsBetween(
  events: readonly CalendarEvent[],
  from: number,
  to: number,
  zone: string,
): readonly (Occurrence & { readonly rings: number })[] {
  return events.flatMap((event) => {
    const longest = Math.max(
      0,
      ...[event, ...event.changed].flatMap(({ alarms }) => alarms.map((before) => before * 60_000)),
    );
    if (![event, ...event.changed].some(({ alarms }) => alarms.length > 0)) return [];
    return occurrences(event, wallAt(from, zone) - DAY, wallAt(to, zone) + longest + DAY, zone)
      .filter(({ what }) => what.status !== 'cancelled')
      .flatMap((one) =>
        one.what.alarms.map((before) => ({
          ...one,
          rings: momentOf(one.start, zone) - before * 60_000,
        })),
      )
      .filter(({ rings }) => rings > from && rings <= to);
  });
}
