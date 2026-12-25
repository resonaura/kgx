/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { DAY, HOUR, momentOf, wallAt, writeDay, writeWall } from '@kgx/desktop/data';
import { colourOf } from '../src/answers/colour.js';
import { daysOf } from '../src/answers/days.js';
import { signsOf } from '../src/answers/signs.js';
import { baseOf, sumOf, tidy, writeNumber } from '../src/answers/sum.js';
import { convert } from '../src/answers/units.js';
import { lengthIn, whenIn } from '../src/answers/when.js';
import { timeOf } from '../src/answers/zones.js';

/** A Friday. */
const NOW = Date.UTC(2026, 11, 25, 13, 20);

describe('sums', () => {
  it.each([
    ['(1250 * 0.13) + 45', 207.5],
    ['15% of 240', 36],
    ['200 + 12%', 224],
    ['200 - 12%', 176],
    ['50%*8', 4],
    ['7 % 3', 1],
    ['0.1+0.2', 0.3],
    ['2^3^2', 512],
    ['-2^2', -4],
    ['2 * -3', -6],
    ['sqrt(16) + 1', 5],
    ['√ 9', 3],
    ['sin(30)', 0.5],
    ['1 200 + 1', 1201],
    ['1,5 * 2', 3],
    ['0xff + 1', 256],
    ['1e3 * 2', 2000],
    ['3 × 4 ÷ 2', 6],
    ['(2 + 3', 5],
  ])('%s', (text, value) => {
    const sum = sumOf(text);
    expect(sum === null ? null : tidy(sum)).toBe(value);
  });

  it.each(['42', 'notes', '2 notes', '1/0', '+', '(', 'e', '12 34', '2 +', 'x * 2', '192.168.1.1'])(
    'is none: %s',
    (text) => expect(sumOf(text)).toBeNull(),
  );

  it('writes numbers and other bases', () => {
    expect(writeNumber(1234567.891)).toBe('1 234 567.891');
    expect(writeNumber(-1234)).toBe('-1 234');
    expect(writeNumber(1e21)).toBe('1e21');
    expect(baseOf('0xff to dec')).toBe('255');
    expect(baseOf('42 to bin')).toBe('0b101010');
    expect(baseOf('0b101 in hex')).toBe('0x5');
    expect(baseOf('42 to notes')).toBeNull();
  });
});

describe('units', () => {
  it.each([
    ['192 cm to ft', 6.2992, 'ft'],
    ['25 c to f', 77, '°F'],
    ['-40 °f in °c', -40, '°C'],
    ['4.5 gb to mb', 4500, 'MB'],
    ['1 GiB to MB', 1073.7418, 'MB'],
    ['100 km/h to mph', 62.1371, 'mph'],
    ['5 фунтов в кг', 2.268, 'kg'],
    ['2 cups to ml', 473.1765, 'ml'],
  ])('%s', (text, value, unit) => {
    const made = convert(text);
    expect(made?.unit).toBe(unit);
    expect(made?.value).toBeCloseTo(value, 3);
  });
  it.each(['5 kg to m', '5 to 6', 'cm to ft', '5 apples to pears'])('not %s', (text) =>
    expect(convert(text)).toBeNull(),
  );
});

describe('days and times in a text', () => {
  const read = (text: string) => {
    const when = whenIn(text, NOW);
    return when && [writeWall(when.start), writeWall(when.end), when.allDay, when.rest];
  };
  it.each([
    ['Встреча завтра в 15:00', '2026-12-26T15:00', '2026-12-26T16:00', false, 'Встреча'],
    ['Зустріч післязавтра о 9', '2026-12-27T09:00', '2026-12-27T10:00', false, 'Зустріч'],
    ['Lunch tomorrow at 1pm for 90 min', '2026-12-26T13:00', '2026-12-26T14:30', false, 'Lunch'],
    ['Trip on Feb 28', '2027-02-28T00:00', '2027-03-01T00:00', true, 'Trip'],
    ['Birthday 3 January 2028', '2028-01-03T00:00', '2028-01-04T00:00', true, 'Birthday'],
    ['Call 10:00', '2026-12-26T10:00', '2026-12-26T11:00', false, 'Call'],
    ['Call 18:00', '2026-12-25T18:00', '2026-12-25T19:00', false, 'Call'],
    ['Call in 2 hours', '2026-12-25T15:20', '2026-12-25T16:20', false, 'Call'],
    ['Tea monday 15:00-16:30', '2026-12-28T15:00', '2026-12-28T16:30', false, 'Tea'],
    ['Night 23:00-01:00', '2026-12-25T23:00', '2026-12-26T01:00', false, 'Night'],
    ['Йога в пятницу в 19', '2026-12-25T19:00', '2026-12-25T20:00', false, 'Йога'],
    ['Report next friday', '2027-01-01T00:00', '2027-01-02T00:00', true, 'Report'],
    ['Visit 2027-01-05 9am', '2027-01-05T09:00', '2027-01-05T10:00', false, 'Visit'],
    ['Дача 5 января', '2027-01-05T00:00', '2027-01-06T00:00', true, 'Дача'],
  ])('%s', (text, start, end, allDay, rest) => {
    expect(read(text)).toEqual([`${start}:00`, `${end}:00`, allDay, rest]);
  });
  it.each(['Buy 3 lemons', 'Feb 31', 'Room 25:00', 'Marching band', 'Sunflower'])(
    'is not in: %s',
    (text) => expect(whenIn(text, NOW)).toBeNull(),
  );

  it('reads how long a timer runs', () => {
    expect(lengthIn('10m')).toEqual({ ms: 600_000, rest: '' });
    expect(lengthIn('1h 30m tea')).toEqual({ ms: 5_400_000, rest: 'tea' });
    expect(lengthIn('5 яйца')).toEqual({ ms: 300_000, rest: 'яйца' });
    expect(lengthIn('90 сек')).toEqual({ ms: 90_000, rest: '' });
    expect(lengthIn('tea')).toBeNull();
    expect(lengthIn('90h')).toBeNull();
  });

  it('counts days', () => {
    const day = (text: string) => {
      const { day: at } = daysOf(text, NOW) ?? {};
      return at === undefined ? null : writeDay(at);
    };
    expect(daysOf('days until Feb 28', NOW)?.count).toBe(65);
    expect(day('+14 days')).toBe('2027-01-08');
    expect(day('3 weeks ago')).toBe('2026-12-04');
    expect(day('in 2 months')).toBe('2027-02-25');
    expect(day('через 10 дней')).toBe('2027-01-04');
    expect(day('14 days')).toBeNull();
    const last = Date.UTC(2027, 0, 31);
    expect(writeDay(daysOf('+1 month', last)?.day ?? 0)).toBe('2027-02-28');
  });
});

describe('the time elsewhere', () => {
  const now = momentOf(NOW, 'Europe/Kyiv');
  it('tells it in a city, also by its other name', () => {
    const tokyo = timeOf('time in Tokyo', now, 'Europe/Kyiv');
    expect(tokyo?.wall).toBe(wallAt(now, 'Asia/Tokyo'));
    expect(timeOf('time in San Francisco', now, 'Europe/Kyiv')?.place.zone).toBe(
      'America/Los_Angeles',
    );
    expect(timeOf('время в токио', now, 'Europe/Kyiv')?.place.zone).toBe('Asia/Tokyo');
    expect(timeOf('time in Nowhereville', now, 'Europe/Kyiv')).toBeNull();
  });
  it('carries a time from one zone to another, with the day', () => {
    const made = timeOf('18:00 CET to PST', now, 'Europe/Kyiv');
    expect((made?.wall ?? 0) % DAY).toBe(9 * HOUR);
    const next = timeOf('8pm New York in Tokyo', now, 'Europe/Kyiv');
    expect((next?.wall ?? 0) % DAY).toBe(10 * HOUR);
    expect(next?.days).toBe(1);
  });
});

describe('colours and characters', () => {
  it('writes a colour in each way', () => {
    const forms = {
      hex: '#ff3b30',
      rgb: 'rgb(255, 59, 48)',
      hsl: 'hsl(3, 100%, 59%)',
      oklch: 'oklch(65.4% 0.232 28.7)',
    };
    expect(colourOf('#ff3b30')).toEqual(forms);
    expect(colourOf('rgb(255, 59, 48)')).toEqual(forms);
    expect(colourOf('hsl(0, 0%, 100%)')?.hex).toBe('#ffffff');
    expect(colourOf('#fff')?.oklch).toBe('oklch(100.0% 0.000 0.0)');
    expect(colourOf('rgb(256, 0, 0)')).toBeNull();
    expect(colourOf('#ff')).toBeNull();
  });
  it('finds a character by a word', () => {
    expect(signsOf(':fox')[0]?.sign).toBe('🦊');
    expect(signsOf('emoji fire')[0]?.sign).toBe('🔥');
    expect(signsOf('fox')).toEqual([]);
  });
});
