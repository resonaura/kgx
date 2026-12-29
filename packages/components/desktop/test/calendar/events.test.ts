/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { inEnglish, phraseWords } from '../../src/locale/phrase.js';
import { readCalendarFile } from '../../src/programs/calendar/ics/read.js';
import { writeCalendarFile } from '../../src/programs/calendar/ics/write.js';
import {
  addEvent,
  changeEvent,
  draftOf,
  placed,
  removeEvent,
  removeList,
  takeEvents,
  type Draft,
  type Scope,
} from '../../src/programs/calendar/library/change.js';
import { alarmsBetween, allOccurrences } from '../../src/programs/calendar/library/occur.js';
import { readCalendarText, writeCalendar } from '../../src/programs/calendar/library/read.js';
import { EMPTY_CALENDAR, type CalendarLibrary } from '../../src/programs/calendar/library/types.js';
import { readRule } from '../../src/programs/calendar/time/rule.js';
import { momentOf, readWall, writeWall } from '../../src/programs/calendar/time/zone.js';

const BERLIN = 'Europe/Berlin';
const NOW = Date.UTC(2026, 2, 1);
const wall = (text: string): number => readWall(text) ?? Number.NaN;

const draft = (start: string, end: string, rule?: string, more: Partial<Draft> = {}): Draft => {
  const zone = more.zone === undefined ? BERLIN : more.zone;
  const read = rule === undefined ? null : readRule(rule, zone);
  return {
    title: 'Tea',
    place: '',
    text: '',
    url: '',
    start,
    end,
    allDay: start.length === 10,
    status: 'confirmed',
    alarms: [],
    calendar: 'home',
    zone,
    ...(read ? { rule: read } : {}),
    ...more,
  };
};
const holding = (...drafts: readonly Draft[]): CalendarLibrary =>
  drafts.reduce((library, one) => addEvent(library, one, NOW)[0], EMPTY_CALENDAR);
const shown = (library: CalendarLibrary, from: string, to: string, zone = BERLIN) =>
  allOccurrences(library.events, wall(from), wall(to), zone);
const starts = (library: CalendarLibrary, from: string, to: string, zone = BERLIN) =>
  shown(library, from, to, zone).map(({ start }) => writeWall(start).slice(5, 16));

describe('times of an event', () => {
  it('stay at their hour over the change of the clocks, and move for somebody elsewhere', () => {
    const library = holding(
      draft('2026-03-27T09:00:00', '2026-03-27T10:00:00', 'FREQ=DAILY;COUNT=5'),
    );
    const range = ['2026-03-27', '2026-04-02'] as const;
    expect(starts(library, ...range)).toEqual([
      '03-27T09:00',
      '03-28T09:00',
      '03-29T09:00',
      '03-30T09:00',
      '03-31T09:00',
    ]);
    expect(starts(library, ...range, 'Asia/Tokyo')).toEqual([
      '03-27T17:00',
      '03-28T17:00',
      '03-29T16:00',
      '03-30T16:00',
      '03-31T16:00',
    ]);
  });

  it('last as long in the night when the clocks change', () => {
    const library = holding(
      draft('2026-03-28T01:00:00', '2026-03-28T04:00:00', 'FREQ=DAILY;COUNT=2'),
    );
    expect(shown(library, '2026-03-29', '2026-03-30').map(({ end }) => writeWall(end))).toEqual([
      '2026-03-29T05:00:00',
    ]);
  });

  it('are the same everywhere for whole days and for those without a zone', () => {
    const library = holding(
      draft('2026-05-01', '2026-05-03'),
      draft('2026-05-01T08:00:00', '2026-05-01T09:00:00', undefined, { zone: null }),
    );
    expect(starts(library, '2026-05-01', '2026-05-02', 'Pacific/Auckland')).toEqual([
      '05-01T00:00',
      '05-01T08:00',
    ]);
    expect(shown(library, '2026-05-02', '2026-05-03')).toHaveLength(1);
    expect(shown(library, '2026-05-03', '2026-05-04')).toHaveLength(0);
  });
});

describe('a change of a repeated event', () => {
  const RANGE = ['2026-03-01', '2026-04-30'] as const;
  const weekly = (rule = 'FREQ=WEEKLY;COUNT=5'): CalendarLibrary =>
    holding(draft('2026-03-02T09:00:00', '2026-03-02T10:00:00', rule));
  const move = (
    library: CalendarLibrary,
    nth: number,
    by: number,
    scope: Scope,
  ): CalendarLibrary => {
    const one = shown(library, ...RANGE)[nth];
    if (!one) throw new Error('There is no such time.');
    const next = placed(draftOf(one.event, one.what), one.start + by, one.end + by, false, BERLIN);
    return changeEvent(library, one, next, scope, NOW + 1);
  };
  const HOUR = 3_600_000;

  it('is for one, for the rest or for all', () => {
    const library = weekly();
    expect(starts(move(library, 2, 2 * HOUR, 'this'), ...RANGE)).toEqual([
      '03-02T09:00',
      '03-09T09:00',
      '03-16T11:00',
      '03-23T09:00',
      '03-30T09:00',
    ]);
    const rest = move(library, 2, 2 * HOUR, 'following');
    expect(starts(rest, ...RANGE)).toEqual([
      '03-02T09:00',
      '03-09T09:00',
      '03-16T11:00',
      '03-23T11:00',
      '03-30T11:00',
    ]);
    expect(rest.events).toHaveLength(2);
    expect(starts(move(library, 2, 2 * HOUR, 'all'), ...RANGE)).toEqual([
      '03-02T11:00',
      '03-09T11:00',
      '03-16T11:00',
      '03-23T11:00',
      '03-30T11:00',
    ]);
  });

  it('keeps what was said of single times where only the hour is another', () => {
    const changed = move(move(weekly(), 1, HOUR, 'this'), 3, 2 * HOUR, 'all');
    expect(starts(changed, ...RANGE)).toEqual([
      '03-02T11:00',
      '03-09T12:00',
      '03-16T11:00',
      '03-23T11:00',
      '03-30T11:00',
    ]);
  });

  it('takes the day of the rule along', () => {
    const library = weekly('FREQ=WEEKLY;COUNT=4;BYDAY=MO,TH');
    expect(starts(move(library, 0, 24 * HOUR, 'all'), ...RANGE)).toEqual([
      '03-03T09:00',
      '03-05T09:00',
      '03-10T09:00',
      '03-12T09:00',
    ]);
  });

  it('removes one, the rest or all', () => {
    const library = weekly();
    const third = shown(library, ...RANGE)[2];
    if (!third) throw new Error('no');
    expect(starts(removeEvent(library, third, 'this', NOW), ...RANGE)).toEqual([
      '03-02T09:00',
      '03-09T09:00',
      '03-23T09:00',
      '03-30T09:00',
    ]);
    expect(starts(removeEvent(library, third, 'following', NOW), ...RANGE)).toEqual([
      '03-02T09:00',
      '03-09T09:00',
    ]);
    expect(removeEvent(library, third, 'all', NOW).events).toEqual([]);
  });

  it('gives a whole day a zone when it gets an hour, and takes it back', () => {
    const day = draft('2026-05-01', '2026-05-02', undefined, { zone: null });
    const timed = placed(day, wall('2026-05-01T10:00'), wall('2026-05-01T11:00'), false, BERLIN);
    expect(timed).toMatchObject({ zone: BERLIN, start: '2026-05-01T10:00:00', allDay: false });
    expect(placed(timed, wall('2026-05-04'), wall('2026-05-05'), true, BERLIN)).toMatchObject({
      zone: null,
      start: '2026-05-04',
      end: '2026-05-05',
    });
    const tokyo = { ...timed, zone: 'Asia/Tokyo' };
    expect(
      placed(tokyo, wall('2026-05-01T10:00'), wall('2026-05-01T11:00'), false, BERLIN).start,
    ).toBe('2026-05-01T17:00:00');
  });
});

describe('alarms', () => {
  it('ring at their moment, once, also a day before', () => {
    const library = holding(
      draft('2026-03-28T09:00:00', '2026-03-28T10:00:00', 'FREQ=DAILY', { alarms: [15, 1440] }),
    );
    const from = momentOf(wall('2026-03-29T08:00'), BERLIN);
    const rings = alarmsBetween(library.events, from, from + 3_600_000, BERLIN);
    // A day before counts 24 hours, and the clocks have not changed between them.
    expect(rings.map(({ rings: at }) => new Date(at).toISOString())).toEqual([
      '2026-03-29T06:45:00.000Z',
      '2026-03-29T07:00:00.000Z',
    ]);
    expect(alarmsBetween(library.events, from + 3_600_000, from + 7_200_000, BERLIN)).toEqual([]);
  });
});

const FILE = `BEGIN:VCALENDAR
VERSION:2.0
X-WR-CALNAME:Work\\, mostly
BEGIN:VTIMEZONE
TZID:Customized
X-LIC-LOCATION:Europe/Kyiv
END:VTIMEZONE
BEGIN:VEVENT
UID:stand-up@example.org
DTSTAMP:20260101T000000Z
DTSTART;TZID="W. Europe Standard Time":20260302T090000
DURATION:PT30M
RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20260330T070000Z
EXDATE;TZID=W. Europe Standard Time:20260309T090000
SUMMARY:Stand-up\\; short
DESCRIPTION:One line\\nand a long one that goes on and on until it does not f
 it any more
ATTENDEE;CN="Mira: a friend":mailto:mira@example.org
BEGIN:VALARM
ACTION:DISPLAY
TRIGGER:-PT10M
END:VALARM
END:VEVENT
BEGIN:VEVENT
UID:stand-up@example.org
RECURRENCE-ID:20260316T080000Z
DTSTART;TZID=Europe/London:20260316T100000
DTEND;TZID=Europe/London:20260316T103000
SUMMARY:Stand-up later
END:VEVENT
BEGIN:VEVENT
UID:kyiv
DTSTART;TZID=Customized:20260305T100000
DTEND;TZID=Customized:20260305T110000
SUMMARY:Call
END:VEVENT
BEGIN:VEVENT
UID:day
DTSTART;VALUE=DATE:20260306
SUMMARY:Day off
END:VEVENT
BEGIN:VEVENT
UID:odd
DTSTART;TZID=Nowhere/Else:20260307T100000
RRULE:FREQ=WEEKLY;BYEASTER=1
SUMMARY:Odd
END:VEVENT
BEGIN:VEVENT
UID:broken
SUMMARY:Broken
END:VEVENT
BEGIN:VTODO
SUMMARY:Later
END:VTODO
END:VCALENDAR
`;

describe('calendar files', () => {
  it('are read with their zones, exceptions and lengths', () => {
    const { name, events, problems } = readCalendarFile(FILE);
    const library = takeEvents(EMPTY_CALENDAR, events, 'work');
    expect(name).toBe('Work, mostly');
    expect(
      shown(library, '2026-03-01', '2026-04-10').map(({ start, what }) => [
        writeWall(start).slice(5, 16),
        what.title,
      ]),
    ).toEqual([
      ['03-02T09:00', 'Stand-up; short'],
      ['03-05T09:00', 'Call'],
      ['03-06T00:00', 'Day off'],
      ['03-07T10:00', 'Odd'],
      ['03-16T11:00', 'Stand-up later'],
      ['03-23T09:00', 'Stand-up; short'],
      ['03-30T09:00', 'Stand-up; short'],
    ]);
    const [first] = library.events;
    expect(first).toMatchObject({
      zone: BERLIN,
      end: '2026-03-02T09:30:00',
      alarms: [10],
      calendar: 'work',
    });
    expect(first?.text).toBe(
      'One line\nand a long one that goes on and on until it does not fit any more',
    );
    expect(problems.map((problem) => phraseWords(problem, inEnglish)).join('\n')).toMatch(
      /Broken[^]*left out: 1[^]*Nowhere\/Else[^]*Odd/,
    );
  });

  it('come back the same, with the lines that nobody knew', () => {
    const { events } = readCalendarFile(FILE);
    const written = writeCalendarFile(events, 'Wörk', NOW);
    expect(readCalendarFile(written).events).toEqual(events);
    expect(written).toContain('ATTENDEE;CN="Mira: a friend":mailto:mira@example.org');
    for (const line of written.split('\r\n'))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(written).toMatch(
      /BEGIN:DAYLIGHT\r\nDTSTART:\d{4}03\d\dT020000\r\nTZOFFSETFROM:\+0100\r\nTZOFFSETTO:\+0200\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU/,
    );
  });

  it('cannot say more than they are', () => {
    expect(readCalendarFile('hello')).toEqual({
      events: [],
      problems: [{ text: 'This is not a calendar file.' }],
    });
    const [, , day] = readCalendarFile(FILE).events;
    if (!day) throw new Error('no');
    const sly = { ...day, title: 'a\r\nEND:VEVENT\nBEGIN:VEVENT', url: 'x\r\nATTACH:y' };
    const [again, more] = readCalendarFile(writeCalendarFile([sly], '', NOW)).events;
    expect(more).toBeUndefined();
    expect(again?.title).toBe('a\nEND:VEVENT\nBEGIN:VEVENT');
    expect(again?.rest).toEqual([]);
  });

  it('do not write over what is newer here', () => {
    const { events } = readCalendarFile(FILE);
    const library = takeEvents(EMPTY_CALENDAR, events, 'work');
    const mine = {
      ...library,
      events: library.events.map((event) => ({ ...event, title: 'Mine', edited: NOW })),
    };
    expect(takeEvents(mine, events, 'home').events).toEqual(mine.events);
  });
});

describe('a saved calendar', () => {
  it('comes back the same, without what is broken in it', () => {
    const library = takeEvents(EMPTY_CALENDAR, readCalendarFile(FILE).events, 'work');
    expect(readCalendarText(writeCalendar(library))).toEqual(library);
    expect(readCalendarText('{')).toBeNull();
    const broken = {
      events: [
        { id: 'a', start: 'soon' },
        { id: 'b', start: '2026-01-01', end: '2025-01-01', calendar: 'gone' },
      ],
    };
    expect(readCalendarText(JSON.stringify(broken))?.events).toMatchObject([
      { id: 'b', end: '2026-01-01', calendar: 'home' },
    ]);
  });

  it('has always a list, and loses the events of one that is removed', () => {
    const library = holding(draft('2026-01-01', '2026-01-02'));
    const next = removeList(library, 'home');
    expect([next.events, next.preferences.calendar]).toEqual([[], 'work']);
    expect(removeList(next, 'work')).toBe(next);
  });
});
