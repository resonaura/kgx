/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CalendarEvent, Happening } from '../library/types.js';
import { writeRule, writeStamp } from '../time/rule.js';
import { momentOf, readWall, writeWall } from '../time/zone.js';
import { fold, writeText } from './lines.js';
import { writeZone } from './zones.js';

const when = (name: string, text: string, zone: string | null, allDay: boolean): string =>
  allDay
    ? `${name};VALUE=DATE:${writeStamp(text.slice(0, 10))}`
    : zone === null
      ? `${name}:${writeStamp(text)}`
      : zone === 'UTC'
        ? `${name}:${writeStamp(text)}Z`
        : `${name};TZID=${zone}:${writeStamp(text)}`;

const moment = (time: number): string => `${writeStamp(writeWall(time))}Z`;

function writeLength(minutes: number): string {
  const size = Math.abs(minutes);
  return `${minutes > 0 ? '-' : ''}PT${size}M`;
}

const written = (name: string, text: string): readonly string[] =>
  text === '' ? [] : [`${name}:${writeText(text)}`];

function happening(what: Happening, zone: string | null): readonly string[] {
  return [
    `SUMMARY:${writeText(what.title)}`,
    when('DTSTART', what.start, zone, what.allDay),
    when('DTEND', what.end, zone, what.allDay),
    ...written('LOCATION', what.place),
    ...written('DESCRIPTION', what.text),
    ...(what.url === '' ? [] : [`URL:${what.url.replaceAll(/\s/g, '')}`]),
    ...(what.status === 'confirmed' ? [] : [`STATUS:${what.status.toUpperCase()}`]),
  ];
}

const alarms = (what: Happening): readonly string[] =>
  what.alarms.flatMap((before) => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${writeText(what.title)}`,
    `TRIGGER:${writeLength(before)}`,
    'END:VALARM',
  ]);

function writeEvent(event: CalendarEvent): readonly string[] {
  const { id, zone, allDay, rule } = event;
  const stamps = [
    `UID:${id}`,
    `DTSTAMP:${moment(event.edited)}`,
    `CREATED:${moment(event.created)}`,
    `LAST-MODIFIED:${moment(event.edited)}`,
  ];
  return [
    'BEGIN:VEVENT',
    ...stamps,
    ...happening(event, zone),
    ...(rule ? [`RRULE:${writeRule(rule, zone, allDay)}`] : []),
    ...event.extra.map((at) => when('RDATE', at, zone, allDay)),
    ...event.except.map((at) => when('EXDATE', at, zone, allDay)),
    ...event.rest,
    ...alarms(event),
    'END:VEVENT',
    ...event.changed.flatMap((one) => [
      'BEGIN:VEVENT',
      ...stamps,
      when('RECURRENCE-ID', one.at, zone, allDay),
      ...happening(one, zone),
      ...alarms(one),
      'END:VEVENT',
    ]),
  ];
}

/** Writes events as a calendar file, which other programs read. */
export function writeCalendarFile(
  events: readonly CalendarEvent[],
  name: string,
  now: number = Date.now(),
): string {
  const zones = new Map<string, number>();
  for (const { zone, start, allDay } of events) {
    if (zone === null || zone === 'UTC' || allDay) continue;
    const at = momentOf(readWall(start) ?? 0, zone);
    zones.set(zone, Math.min(at, zones.get(zone) ?? at));
  }
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//KazumiGX//YuzuOS Calendar//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${writeText(name)}`,
    ...[...zones].flatMap(([zone, from]) => writeZone(zone, from, now)),
    ...events.flatMap(writeEvent),
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}
