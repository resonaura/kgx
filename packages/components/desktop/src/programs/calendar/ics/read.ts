/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId } from '../../notes/text/types.js';
import { endAfter } from '../library/occur.js';
import { STATUSES, type CalendarEvent, type Changed, type Happening } from '../library/types.js';
import { readRule, readStamp } from '../time/rule.js';
import {
  DAY,
  HOUR,
  MINUTE,
  momentOf,
  readWall,
  wallAt,
  writeDay,
  writeWall,
} from '../time/zone.js';
import { readComponents, readText, type Component, type Line } from './lines.js';
import { zoneNamed } from './zones.js';
import { phrase, type Phrase } from '../../../locale/phrase.js';

export interface CalendarFile {
  /** The name that the file gives itself. */
  readonly name?: string;
  /** Default IANA zone advertised by `X-WR-TIMEZONE`, if known. */
  readonly timeZone?: string;
  readonly events: readonly CalendarEvent[];
  /** What could not be taken over as it was meant, for the person to know. */
  readonly problems: readonly Phrase[];
}

/** What becomes a field of ours; every other line is kept as it is. */
const KNOWN = new Set([
  'UID',
  'SUMMARY',
  'DESCRIPTION',
  'LOCATION',
  'URL',
  'STATUS',
  'DTSTART',
  'DTEND',
  'DURATION',
  'RRULE',
  'RDATE',
  'EXDATE',
  'RECURRENCE-ID',
  'DTSTAMP',
  'CREATED',
  'LAST-MODIFIED',
]);

interface When {
  readonly text: string;
  readonly zone: string | null;
  readonly unknown?: string;
}

const wallOf = (text: string): number => readWall(text) ?? 0;

/** `PT1H30M`, `-P1D`: in milliseconds; null where it is no length. */
export function readLength(text: string): number | null {
  const found = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    text.trim(),
  );
  if (!found) return null;
  const [weeks = 0, days = 0, hours = 0, minutes = 0, seconds = 0] = found
    .slice(2)
    .map((part) => Number(part ?? 0));
  const length = (weeks * 7 + days) * DAY + hours * HOUR + minutes * MINUTE + seconds * 1000;
  return found[1] === '-' ? -length : length;
}

function readWhen({ options, value }: Line, zones: readonly Component[]): When | null {
  const text = readStamp(value.trim());
  if (text === null) return null;
  if (text.length === 10) return { text, zone: null };
  if (value.trim().endsWith('Z')) return { text, zone: 'UTC' };
  const name = options.TZID;
  if (name === undefined) return { text, zone: null };
  const zone = zoneNamed(name, zones);
  return zone === null ? { text, zone, unknown: name } : { text, zone };
}

/** The same moment on the wall of an event. */
function onWall({ text, zone: from }: When, zone: string | null, allDay: boolean): string {
  if (allDay) return text.slice(0, 10);
  const wall = wallOf(text);
  return writeWall(
    from === null || zone === null || from === zone ? wall : wallAt(momentOf(wall, from), zone),
  );
}

interface Read {
  readonly id: string;
  readonly what: Happening;
  readonly zone: string | null;
  readonly at?: When;
  readonly created: number;
  readonly edited: number;
  readonly component: Component;
}

function readAlarms({ inside }: Component): readonly number[] {
  return inside
    .filter(({ name }) => name === 'VALARM')
    .flatMap(({ lines }) => {
      const trigger = lines.find(({ name }) => name === 'TRIGGER');
      if (!trigger || trigger.options.RELATED === 'END') return [];
      const length = readLength(trigger.value);
      return length === null ? [] : [Math.round(-length / MINUTE)];
    });
}

type Problem = (...said: Parameters<typeof phrase>) => void;

function readOne(component: Component, zones: readonly Component[]): Read | Phrase {
  const { lines } = component;
  const line = (name: string): Line | undefined => lines.find((one) => one.name === name);
  const text = (name: string): string => readText(line(name)?.value ?? '');
  const title = text('SUMMARY');
  const started = line('DTSTART');
  const start = started && readWhen(started, zones);
  if (!start)
    return title === ''
      ? phrase('An event without a name has no time and was left out.')
      : phrase('“{name}” has no time and was left out.', { name: title });
  const allDay = start.text.length === 10;
  const { zone } = start;
  const ended = line('DTEND');
  const end = ended && readWhen(ended, zones);
  const length = readLength(line('DURATION')?.value ?? '');
  const from = wallOf(start.text);
  const to = end
    ? onWall(end, zone, allDay)
    : allDay
      ? writeDay(from + Math.max(DAY, length ?? 0))
      : writeWall(endAfter(from, Math.max(0, length ?? 0), zone));
  const moment = (name: string): number => wallOf(readStamp(line(name)?.value.trim() ?? '') ?? '');
  const edited = moment('LAST-MODIFIED') || moment('DTSTAMP');
  const own = line('RECURRENCE-ID');
  const at = own && readWhen(own, zones);
  return {
    id: line('UID')?.value.trim() || newId(),
    zone,
    ...(at ? { at } : {}),
    what: {
      title,
      place: text('LOCATION'),
      text: text('DESCRIPTION'),
      url: line('URL')?.value.trim() ?? '',
      start: allDay ? start.text : writeWall(from),
      end: wallOf(to) < from ? start.text : to,
      allDay,
      status: STATUSES.find((one) => one === text('STATUS').toLowerCase()) ?? 'confirmed',
      alarms: readAlarms(component),
    },
    created: moment('CREATED') || edited,
    edited,
    component,
  };
}

/** Reads a calendar file. Its zones become those that everybody knows. */
export function readCalendarFile(source: string): CalendarFile {
  const problems = new Map<string, Phrase>();
  const tell: Problem = (text, values) => {
    problems.set(JSON.stringify([text, values]), phrase(text, values));
  };
  const calendars = readComponents(source).filter(({ name }) => name === 'VCALENDAR');
  const events = calendars.flatMap(({ inside }): readonly CalendarEvent[] => {
    const zones = inside.filter(({ name }) => name === 'VTIMEZONE');
    const read = inside
      .filter(({ name }) => name === 'VEVENT')
      .flatMap((component) => {
        const one = readOne(component, zones);
        if (!('text' in one)) return [one];
        tell(one.text, one.values);
        return [];
      });
    const others = inside.filter(({ name }) => ['VTODO', 'VJOURNAL'].includes(name)).length;
    if (others > 0) tell('Tasks and journals left out: {count}', { count: others });
    for (const { lines } of read.map(({ component }) => component))
      for (const line of lines) {
        const { unknown } = (line.name === 'DTSTART' && readWhen(line, zones)) || {};
        if (unknown !== undefined)
          tell('The time zone “{zone}” is not known, so its times are as on the wall.', {
            zone: unknown,
          });
      }
    const mains = new Map<string, Read>();
    for (const one of read) {
      const old = mains.get(one.id);
      if (!one.at && (!old || old.edited <= one.edited)) mains.set(one.id, one);
    }
    // A single time whose event is not in the file, such as an invitation to one of many.
    const alone = read.filter(({ id, at }) => at && !mains.has(id));
    return [
      ...[...mains.values()].map((main) =>
        whole(
          main,
          read.filter(({ id, at }) => at && id === main.id),
          zones,
          tell,
        ),
      ),
      ...alone.map((one) => {
        const id = `${one.id}/${one.at?.text ?? ''}`;
        return whole({ ...one, id }, [], zones, tell);
      }),
    ];
  });
  const name = calendars[0]?.lines.find((line) => line.name === 'X-WR-CALNAME')?.value;
  const rawZone = calendars[0]?.lines.find((line) => line.name === 'X-WR-TIMEZONE')?.value?.trim();
  const timeZone =
    rawZone !== undefined
      ? (zoneNamed(
          rawZone,
          calendars[0]?.inside.filter(({ name: n }) => n === 'VTIMEZONE') ?? [],
        ) ?? undefined)
      : undefined;
  if (calendars.length === 0) tell('This is not a calendar file.');
  return {
    ...(name === undefined ? {} : { name: readText(name) }),
    ...(timeZone === undefined ? {} : { timeZone }),
    events,
    problems: [...problems.values()],
  };
}

function whole(
  main: Read,
  others: readonly Read[],
  zones: readonly Component[],
  tell: Problem,
): CalendarEvent {
  const { what, zone, component } = main;
  const { lines } = component;
  const rules = lines.filter(({ name }) => name === 'RRULE');
  const rule = rules[0] ? readRule(rules[0].value, zone) : null;
  if (rules.length > (rule ? 1 : 0))
    tell('“{name}” repeats in a way that is not known. Its line is kept.', { name: what.title });
  const times = (wanted: string): readonly string[] =>
    lines
      .filter(({ name }) => name === wanted)
      .flatMap((line) =>
        line.value.split(',').flatMap((value) => {
          // Of a span only the beginning is taken; it lasts as long as the others.
          const when = readWhen({ ...line, value: value.split('/')[0] ?? '' }, zones);
          return when ? [onWall(when, zone, what.allDay)] : [];
        }),
      );
  return {
    ...what,
    id: main.id,
    calendar: '',
    zone,
    ...(rule ? { rule } : {}),
    extra: times('RDATE'),
    except: times('EXDATE'),
    changed: others.flatMap(({ at, what: other, zone: from }): Changed[] => {
      if (!at) return [];
      const move = (text: string): string =>
        other.allDay ? text : onWall({ text, zone: from }, zone, false);
      return [
        {
          ...other,
          start: move(other.start),
          end: move(other.end),
          at: onWall(at, zone, what.allDay),
        },
      ];
    }),
    created: main.created,
    edited: main.edited,
    rest: lines
      .filter(({ name }) => !KNOWN.has(name) || (name === 'RRULE' && !rule))
      .map(({ source }) => source),
  };
}
