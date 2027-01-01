/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { compassPoint } from '../../src/locale/time/compass.js';
import { hourText, periodName, timeParts, timeText } from '../../src/locale/time/hours.js';
import { TIME_LOCALE, type TimeLocale } from '../../src/locale/state.js';
import { dayName, formatSystemTime } from '../../src/locale/system.js';

const person = (language: string, region: string, is24HourTime = false): TimeLocale => ({
  ...TIME_LOCALE,
  preferredLanguages: [language],
  region,
  is24HourTime,
});

describe('times in the language of the person', () => {
  it('say the half of the day where the language says it', () => {
    expect(timeText(person('en-US', 'US'), 20 * 60 + 5)).toBe('8:05 PM');
    expect(timeText(person('ja', 'JP'), 20 * 60 + 5)).toBe('午後8:05');
    expect(timeParts(person('ko', 'KR'), 0).map((part) => part.period)).toEqual([true, false]);
    expect(timeParts(person('de', 'DE', true), 5).map((part) => part.text)).toEqual(['00:05']);
  });

  it('are short over a narrow column', () => {
    expect(hourText(person('en-US', 'US'), 24)).toBe('12AM');
    expect(hourText(person('ja', 'JP'), 15)).toBe('午後3');
    expect(hourText(person('ja', 'JP', true), 9)).toBe('09');
  });

  it('name the halves and the days', () => {
    expect(periodName(person('zh-Hans', 'CN', true), 'AM')).toBe('上午');
    expect(dayName(person('en-US', 'US'), 1)).toBe('Tomorrow');
    expect(dayName(person('uk', 'UA'), -1)).toBe('Учора');
  });

  it('normalizes dotted lowercase Canadian/Commonwealth a.m./p.m. to crisp uppercase AM/PM', () => {
    const ca = person('en-CA', 'CA', false);
    const morning = formatSystemTime(ca, new Date(2026, 11, 31, 1, 31));
    const evening = formatSystemTime(ca, new Date(2026, 11, 31, 19, 22));
    expect(morning).toMatch(/1:31\s+AM$/);
    expect(evening).toMatch(/7:22\s+PM$/);
    expect(morning).not.toContain('a.m.');
    expect(evening).not.toContain('p.m.');
  });
});

it.each([
  ['en-US', 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'],
  ['ru', 'С ССВ СВ ВСВ В ВЮВ ЮВ ЮЮВ Ю ЮЮЗ ЮЗ ЗЮЗ З ЗСЗ СЗ ССЗ'],
  ['ja', '北 北北東 北東 東北東 東 東南東 南東 南南東 南 南南西 南西 西南西 西 西北西 北西 北北西'],
  [
    'zh-Hans',
    '北 东北偏北 东北 东北偏东 东 东南偏东 东南 东南偏南 南 西南偏南 西南 西南偏西 西 西北偏西 西北 西北偏北',
  ],
])('names the sixteen winds in %s', (language, names) => {
  const s = person(language, 'US');
  expect(names.split(' ').map((_, at) => compassPoint(s, at * 22.5))).toEqual(names.split(' '));
  expect(compassPoint(s, 359)).toBe(names.split(' ')[0]);
});
