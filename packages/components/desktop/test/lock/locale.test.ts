/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import {
  TIME_LOCALE,
  readTimeLocale,
  updateTimeLocale,
  regionalDefaults,
  currencyOf,
} from '../../src/locale/state.js';
import {
  formatSystemTime,
  formatSystemDate,
  formatSystemNumber,
  formatTemperature,
  formatMeasurement,
  formatRain,
} from '../../src/locale/system.js';
import { tzVersion, zoneOffset, validZone } from '../../src/locale/zones.js';
import { matches } from '../../src/settings/navigation.js';
import { describeAlert } from '../../src/programs/weather/alerts.js';
import { minutesOf } from '../../src/programs/weather/astro.js';
import { hourText, timeText } from '../../src/locale/time/hours.js';
import { spanWords } from '../../src/programs/calendar/library/words.js';
import { isMessage, localizeMenu, translate } from '../../src/locale/i18n.js';
import { searchZones } from '../../src/settings/time.js';

it('applies CLDR region defaults independently of language and temperature overrides', () => {
  expect(regionalDefaults('CA')).toMatchObject({
    measurementSystem: 'metric',
    temperatureUnit: 'celsius',
    firstDayOfWeek: 7,
  });
  expect(regionalDefaults('US')).toMatchObject({
    measurementSystem: 'us',
    temperatureUnit: 'fahrenheit',
    is24HourTime: false,
  });
  expect(regionalDefaults('GB')).toMatchObject({
    measurementSystem: 'uk',
    temperatureUnit: 'celsius',
    firstDayOfWeek: 1,
  });
  expect(regionalDefaults('RU')).toMatchObject({
    measurementSystem: 'metric',
    firstDayOfWeek: 1,
    is24HourTime: true,
  });
  expect(regionalDefaults('BS')).toMatchObject({
    measurementSystem: 'metric',
    temperatureUnit: 'fahrenheit',
  });
  expect(currencyOf('CA')).toBe('CAD');
  const ca = updateTimeLocale(TIME_LOCALE, { preferredLanguages: ['en'], region: 'CA' });
  const us = updateTimeLocale(ca, { region: 'US' });
  expect(formatTemperature(us, 0)).toContain('32');
  expect(formatMeasurement(us, 25.4, 'rain')).toContain('1 in');
  const uk = updateTimeLocale(us, { region: 'GB' });
  expect(formatTemperature(uk, 0)).toContain('0');
  expect(formatMeasurement(uk, 1.609344, 'distance')).toContain('1 mi');
  expect(formatMeasurement(uk, 25.4, 'rain')).toContain('25.4 mm');
  expect(formatMeasurement({ ...uk, temperatureUnit: 'fahrenheit' }, 1.609344, 'speed')).toContain(
    '1 mph',
  );
});
it('writes rain, pressure and the hours of the weather as the region does', () => {
  const ca = updateTimeLocale(TIME_LOCALE, { preferredLanguages: ['en'], region: 'CA' });
  const us = updateTimeLocale(ca, { region: 'US' });
  expect(formatRain(ca, 12.4)).toContain('12 mm');
  expect(formatRain(us, 12.7)).toContain('0.5 in');
  expect(formatMeasurement(ca, 1013.25, 'pressure')).toBe('1,013 hPa');
  expect(formatMeasurement(us, 1013.25, 'pressure')).toBe('29.92 inHg');
  expect(formatMeasurement({ ...ca, preferredLanguages: ['ru'] }, 1013, 'pressure')).toContain(
    'гПа',
  );
  const gale = {
    id: 'gale',
    severity: 'watch',
    headline: 'Gale',
    description: 'Gusts up to {amount}.',
    amount: { kind: 'speed', value: 52 },
    source: 'Test',
  } as const;
  expect(describeAlert(gale, ca)).toBe('Gusts up to 52 km/h.');
  expect(describeAlert(gale, us)).toBe('Gusts up to 32 mph.');
  const day = { ...us, is24HourTime: true };
  expect(hourText(us, 15)).toBe('3PM');
  expect(hourText(day, 15)).toBe('15');
  expect(timeText(us, minutesOf(20.25))).toBe('8:15 PM');
  expect(timeText(day, minutesOf(7.5))).toBe('07:30');
  // The nearest minute of the last one of an hour is the next hour.
  expect(timeText(day, minutesOf(7.995))).toBe('08:00');
});
it('names a wall time in the language and the hours of the person', () => {
  const ru = updateTimeLocale(TIME_LOCALE, { preferredLanguages: ['ru'], region: 'RU' });
  const start = Date.UTC(2026, 11, 28, 15, 30);
  const text = spanWords(start, start + 3600000, { allDay: false }, ru);
  expect(text).toContain('15:30');
  expect(text).toMatch(/дек/);
});
it('translates the menus of a program and leaves the names that a person gave', () => {
  const ru = (value: string) => (isMessage(value) ? translate('ru', value) : value);
  const [open, line, sort, move] = localizeMenu(
    [
      { label: 'New Note', shortcut: '⌘N' },
      'separator',
      { label: 'Sort By', submenu: [{ label: 'Date Edited', checked: true }] },
      { label: 'Move To', submenu: [{ label: 'Photos' }] },
    ],
    ru,
  );
  expect(open).toMatchObject({ label: 'Новая заметка', shortcut: '⌘N' });
  expect(line).toBe('separator');
  expect(sort).toMatchObject({ submenu: [{ label: 'Дата изменения', checked: true }] });
  // A folder of the person may have the name of a program.
  expect(move).toMatchObject({ label: 'Переместить в', submenu: [{ label: 'Photos' }] });
});
it('keeps British Columbia on UTC−07 after the 2026 transition independently of host ICU', () => {
  expect(tzVersion >= '2026f').toBe(true);
  const winter = Date.parse('2026-12-17T08:00:00Z');
  const offset = (date: number, id = 'America/Vancouver') => zoneOffset(date, id) / 3600000;
  expect(offset(Date.parse('2026-03-08T09:59:59Z'))).toBe(-8);
  expect(offset(Date.parse('2026-03-08T10:00:00Z'))).toBe(-7);
  expect(offset(winter)).toBe(-7);
  expect(offset(winter, 'America/Los_Angeles')).toBe(-8);
  expect(validZone('America/Coyhaique')).toBe(true);
  expect(validZone('america_vancouver')).toBe(false);
  expect(searchZones('Ванкувер')).toContain('America/Vancouver');
  expect(searchZones('BC Canada')).toContain('America/Vancouver');
});
it('synchronizes hour cycles and keeps the login override until the next master change', () => {
  const at = new Date('2026-12-17T00:03:00Z');
  const s = updateTimeLocale(TIME_LOCALE, {
    region: 'CA',
    preferredLanguages: ['en'],
    timeZone: 'America/Vancouver',
    autoTimeZone: false,
    is24HourTime: true,
  });
  expect(formatSystemTime(s, at)).toBe('17:03');
  const next = updateTimeLocale(s, { show24HourOnLockScreen: false });
  expect(formatSystemTime(next, at, { lock: true, period: false })).toBe('5:03');
  expect(formatSystemTime(next, at)).toBe('17:03');
  expect(
    updateTimeLocale(updateTimeLocale(next, { is24HourTime: false }), { is24HourTime: true })
      .show24HourOnLockScreen,
  ).toBe(true);
  expect(formatSystemDate({ ...next, dateFormat: 'iso' }, at)).toBe('2026-12-16');
  expect(formatSystemNumber({ ...next, numberFormat: 'comma' }, 1234.5)).toBe('1.234,5');
  expect(
    readTimeLocale(
      {
        timeZone: '../unknown',
        region: '??',
        preferredLanguages: [],
        manualDateTimeOffsetMs: Infinity,
      },
      s,
    ),
  ).toEqual(s);
  expect(
    updateTimeLocale({ ...s, autoTime: false, manualDateTimeOffsetMs: 4500 }, { autoTime: true })
      .manualDateTimeOffsetMs,
  ).toBe(0);
});
it('finds localized pages and settings across both dictionaries', () => {
  expect(matches('Appearance', 'жидкое стекло')).toBe(true);
  expect(matches('Language & Region', 'единицы')).toBe(true);
  expect(matches('Date & Time', 'time zone')).toBe(true);
  expect(matches('clockOptions', 'секунды')).toBe(true);
});
