/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { repeated } from '../../src/programs/calendar/time/repeat.js';
import { readRule, writeRule } from '../../src/programs/calendar/time/rule.js';
import {
  momentOf,
  offsetAt,
  readWall,
  wallAt,
  writeWall,
} from '../../src/programs/calendar/time/zone.js';

const wall = (text: string): number => readWall(text) ?? Number.NaN;
const NEW_YORK = 'America/New_York';

/** The first times of a rule, as `09-02 09:00` with the year before where it changes. */
function times(start: string, rule: string, most = 10, from?: string): readonly string[] {
  const read = readRule(rule, NEW_YORK);
  if (!read) throw new Error(`No rule: ${rule}`);
  const found: string[] = [];
  for (const time of repeated(wall(start), read, from === undefined ? undefined : wall(from))) {
    if (found.length === most) break;
    found.push(writeWall(time).slice(0, 16));
  }
  return found;
}
const days = (start: string, rule: string, most?: number): readonly string[] =>
  times(start, rule, most).map((time) => time.slice(0, 10));
const START = '1997-09-02T09:00';

describe('times in a zone', () => {
  it('are left out in spring and come twice in autumn', () => {
    const zone = 'Europe/Berlin';
    expect(new Date(momentOf(wall('2026-03-29T02:30'), zone)).toISOString()).toBe(
      '2026-03-29T01:30:00.000Z',
    );
    expect(writeWall(wallAt(Date.UTC(2026, 2, 29, 1, 30), zone))).toBe('2026-03-29T03:30:00');
    expect(new Date(momentOf(wall('2026-10-25T02:30'), zone)).toISOString()).toBe(
      '2026-10-25T00:30:00.000Z',
    );
    expect(offsetAt(Date.UTC(2026, 6, 1), 'Asia/Kathmandu')).toBe(20_700_000);
  });

  it('go there and back through a year of many zones', () => {
    for (const zone of ['Europe/Kyiv', 'Australia/Lord_Howe', 'America/St_Johns', 'Asia/Tokyo'])
      for (let moment = Date.UTC(2026, 0, 1); moment < Date.UTC(2027, 0, 1); moment += 5_400_000) {
        const again = momentOf(wallAt(moment, zone), zone);
        // An hour that comes twice is taken as its first one.
        if (again !== moment) expect(wallAt(again, zone)).toBe(wallAt(moment, zone));
      }
  });

  it('are none where there is no such day', () => {
    expect(readWall('2026-02-30')).toBeNull();
    expect(readWall('2026-02-01T25:00')).toBeNull();
    expect(readWall('tomorrow')).toBeNull();
  });
});

describe('the examples of RFC 5545', () => {
  it.each([
    ['ten days', 'FREQ=DAILY;COUNT=10', ['1997-09-02', '1997-09-03', '1997-09-11'], [0, 1, 9]],
    ['every tenth day', 'FREQ=DAILY;INTERVAL=10;COUNT=5', ['1997-10-12'], [4]],
    ['Tuesday and Thursday', 'FREQ=WEEKLY;COUNT=10;WKST=SU;BYDAY=TU,TH', ['1997-10-02'], [9]],
    ['days of the month', 'FREQ=MONTHLY;BYMONTHDAY=2,15;COUNT=10', ['1998-01-15'], [9]],
    [
      'first and last',
      'FREQ=MONTHLY;COUNT=10;BYMONTHDAY=1,-1',
      ['1997-09-30', '1997-10-01'],
      [1, 2],
    ],
    ['June and July', 'FREQ=YEARLY;COUNT=10;BYMONTH=6,7', ['1998-06-02', '1998-07-02'], [1, 2]],
    [
      'days of the year',
      'FREQ=YEARLY;INTERVAL=3;COUNT=10;BYYEARDAY=1,100,200',
      ['2000-01-01', '2000-04-09', '2000-07-18'],
      [1, 2, 3],
    ],
    [
      'the 20th Monday',
      'FREQ=YEARLY;BYDAY=20MO',
      ['1998-05-18', '1999-05-17', '2000-05-15'],
      [1, 2, 3],
    ],
    [
      'Monday of week 20',
      'FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO',
      ['1998-05-11', '1999-05-17', '2000-05-15'],
      [1, 2, 3],
    ],
    [
      'Thursdays of March',
      'FREQ=YEARLY;BYMONTH=3;BYDAY=TH',
      ['1998-03-05', '1998-03-26', '1999-03-04'],
      [1, 4, 5],
    ],
    [
      'Friday the 13th',
      'FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13',
      ['1998-02-13', '1998-03-13', '1998-11-13', '1999-08-13', '2000-10-13'],
      [1, 2, 3, 4, 5],
    ],
    [
      'election day',
      'FREQ=YEARLY;INTERVAL=4;BYMONTH=11;BYDAY=TU;BYMONTHDAY=2,3,4,5,6,7,8',
      ['1997-11-04', '2001-11-06'],
      [1, 2],
    ],
    [
      'the third of three days',
      'FREQ=MONTHLY;COUNT=4;BYDAY=TU,WE,TH;BYSETPOS=3',
      ['1997-09-04', '1997-10-07', '1997-11-06'],
      [1, 2, 3],
    ],
    [
      'the last weekday but one',
      'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-2',
      ['1997-09-29', '1997-10-30', '1997-11-27', '1997-12-30'],
      [1, 2, 3, 4],
    ],
    ['every second week', 'FREQ=WEEKLY;INTERVAL=2;WKST=SU', ['1997-09-16', '1997-09-30'], [1, 2]],
    [
      'last Monday but one',
      'FREQ=MONTHLY;COUNT=6;BYDAY=-2MO',
      ['1997-09-22', '1997-10-20'],
      [1, 2],
    ],
  ] as const)('%s', (_name, rule, expected, places) => {
    const found = days(START, rule);
    expect(places.map((at) => found[at])).toEqual(expected);
  });

  it('counts weeks from the day that they begin with', () => {
    const rule = 'FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=';
    expect(days('1997-08-05T09:00', `${rule}MO`)).toEqual([
      '1997-08-05',
      '1997-08-10',
      '1997-08-19',
      '1997-08-24',
    ]);
    expect(days('1997-08-05T09:00', `${rule}SU`)).toEqual([
      '1997-08-05',
      '1997-08-17',
      '1997-08-19',
      '1997-08-31',
    ]);
  });

  it('repeats within a day', () => {
    expect(times(START, 'FREQ=HOURLY;INTERVAL=3;UNTIL=19970902T210000Z')).toEqual([
      '1997-09-02T09:00',
      '1997-09-02T12:00',
      '1997-09-02T15:00',
    ]);
    expect(times(START, 'FREQ=MINUTELY;INTERVAL=90;COUNT=4').at(-1)).toBe('1997-09-02T13:30');
    const each = times(START, 'FREQ=DAILY;BYHOUR=9,10,11,12,13,14,15,16;BYMINUTE=0,20,40', 25);
    expect([each[1], each[23], each[24]]).toEqual([
      '1997-09-02T09:20',
      '1997-09-02T16:40',
      '1997-09-03T09:00',
    ]);
    expect(times(START, 'FREQ=MINUTELY;INTERVAL=20;BYHOUR=9,10,11,12,13,14,15,16', 25)).toEqual(
      each,
    );
    expect(times(START, 'FREQ=MINUTELY;INTERVAL=30;BYDAY=SA', 2)[1]).toBe('1997-09-06T00:00');
    expect(times(START, 'FREQ=HOURLY;INTERVAL=5;BYDAY=SA', 2)[1]).toBe('1997-09-06T03:00');
  });
});

describe('a rule', () => {
  it('leaves out months without the day, and ends where nothing ever comes', () => {
    expect(days('2026-01-31', 'FREQ=MONTHLY', 4)).toEqual([
      '2026-01-31',
      '2026-03-31',
      '2026-05-31',
      '2026-07-31',
    ]);
    expect(days('2024-02-29', 'FREQ=YEARLY', 3)).toEqual([
      '2024-02-29',
      '2028-02-29',
      '2032-02-29',
    ]);
    expect(days('2026-01-31', 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30')).toEqual(['2026-01-31']);
  });

  it('takes week 1 across the new year', () => {
    expect(days('2025-12-29', 'FREQ=YEARLY;BYWEEKNO=1;BYDAY=MO', 3)).toEqual([
      '2025-12-29',
      '2027-01-04',
      '2028-01-03',
    ]);
  });

  it.each([
    'FREQ=DAILY',
    'FREQ=WEEKLY;INTERVAL=3;BYDAY=MO,FR',
    'FREQ=MONTHLY;INTERVAL=5;BYDAY=-1SU',
    'FREQ=YEARLY;INTERVAL=2',
    'FREQ=HOURLY;INTERVAL=7;BYDAY=WE',
    'FREQ=MINUTELY;INTERVAL=1000',
  ])('is the same when it is looked at from later on: %s', (rule) => {
    const from = '1999-05-01T00:00';
    const all = times(START, rule, 100_000)
      .filter((time) => time >= from)
      .slice(0, 5);
    expect(
      times(START, rule, 400, from)
        .filter((time) => time >= from)
        .slice(0, all.length),
    ).toEqual(all);
    if (rule !== 'FREQ=YEARLY;INTERVAL=2') expect(all).toHaveLength(5);
  });

  it('is written as it was read, and none where a part is not understood', () => {
    for (const rule of [
      'FREQ=MONTHLY;INTERVAL=2;COUNT=5;BYDAY=1MO,-1FR',
      'FREQ=YEARLY;UNTIL=20000131T140000Z;BYMONTH=1;BYDAY=SU,MO;WKST=SU',
      'FREQ=WEEKLY;BYSETPOS=-1;BYDAY=MO,WE',
    ]) {
      const read = readRule(rule, NEW_YORK);
      expect(read && writeRule(read, NEW_YORK, false)).toBe(rule);
    }
    for (const rule of [
      '',
      'FREQ=NEVER',
      'FREQ=DAILY;COUNT=0',
      'FREQ=DAILY;BYEASTER=1',
      'FREQ=WEEKLY;BYDAY=XX',
      'FREQ=DAILY;BYHOUR=24',
      'FREQ=DAILY;UNTIL=soon',
    ])
      expect(readRule(rule, null)).toBeNull();
  });
});
