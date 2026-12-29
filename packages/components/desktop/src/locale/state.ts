/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import measurement from 'cldr-core/supplemental/measurementData.json' with { type: 'json' };
import calendar from 'cldr-core/supplemental/calendarPreferenceData.json' with { type: 'json' };
import week from 'cldr-core/supplemental/weekData.json' with { type: 'json' };
import currency from 'cldr-core/supplemental/currencyData.json' with { type: 'json' };
import hours from 'cldr-core/supplemental/timeData.json' with { type: 'json' };
import { englishOf } from './languages/english.js';
import { isLanguage, languageFor } from './languages/list.js';
import { localZone, validZone } from './zones.js';

export const DATES = ['regional', 'iso', 'dmy', 'mdy'] as const;
export const NUMBERS = ['regional', 'decimal', 'comma', 'space'] as const;
export const CALENDARS = [
  'gregory',
  'iso8601',
  'buddhist',
  'japanese',
  'persian',
  'islamic-umalqura',
  'hebrew',
] as const;
export interface TimeLocale {
  readonly autoTime: boolean;
  readonly ntpServer: string;
  readonly manualDateTimeOffsetMs: number;
  readonly is24HourTime: boolean;
  readonly show24HourOnLockScreen: boolean;
  readonly autoTimeZone: boolean;
  readonly timeZone: string;
  readonly preferredLanguages: readonly string[];
  readonly applyLanguageToLoginWindow: boolean;
  readonly region: string;
  readonly calendar: (typeof CALENDARS)[number];
  readonly temperatureUnit: 'celsius' | 'fahrenheit';
  readonly measurementSystem: 'metric' | 'us' | 'uk';
  readonly firstDayOfWeek: 1 | 7 | 6;
  readonly dateFormat: (typeof DATES)[number];
  readonly numberFormat: (typeof NUMBERS)[number];
}
const pick = <T extends string | number>(items: readonly T[], value: unknown, fallback: T): T =>
  items.find((x) => x === value) ?? fallback;
const currencies: Record<
  string,
  readonly Record<string, { _to?: string; _tender?: string; _from?: string } | undefined>[]
> = currency.supplemental.currencyData.region;
export const REGIONS = Object.keys(currencies).filter(
  (r) =>
    /^[A-Z]{2}$/.test(r) &&
    currencies[r].some((entry) =>
      Object.values(entry).some((c) => c && !c._to && c._tender !== 'false'),
    ),
);
export const currencyOf = (region: string) =>
  currencies[region]
    ?.flatMap((e) => Object.entries(e))
    .find(([, d]) => d && !d._to && d._tender !== 'false')?.[0];
export function regionalDefaults(region: string) {
  const data = measurement.supplemental.measurementData;
  const units: Record<string, string> = data.measurementSystem;
  const temp: Record<string, string> = data['measurementSystem-category-temperature'];
  const calendars: Record<string, string[]> = calendar.supplemental.calendarPreferenceData;
  const first: Record<string, string> = week.supplemental.weekData.firstDay;
  const cycles: Record<string, { _preferred: string }> = hours.supplemental.timeData;
  const is24HourTime = (cycles[region] ?? cycles['001'])._preferred === 'H';
  return {
    region,
    is24HourTime,
    show24HourOnLockScreen: is24HourTime,
    measurementSystem: pick(
      ['us', 'uk', 'metric'] as const,
      units[region]?.toLowerCase(),
      'metric',
    ),
    temperatureUnit:
      (temp[region] ?? units[region]) === 'US' ? ('fahrenheit' as const) : ('celsius' as const),
    firstDayOfWeek:
      first[region] === 'sun'
        ? (7 as const)
        : first[region] === 'sat'
          ? (6 as const)
          : (1 as const),
    calendar: pick(CALENDARS, calendars[region]?.[0], 'gregory'),
    dateFormat: 'regional' as const,
    numberFormat: 'regional' as const,
  };
}
const device = new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).maximize();
const deviceRegion = pick(REGIONS, device.region, 'US');
const deviceEnglish = englishOf(deviceRegion);
export const TIME_LOCALE: TimeLocale = {
  ...regionalDefaults(deviceRegion),
  preferredLanguages: [
    ...new Set([languageFor(device.toString()) ?? deviceEnglish, deviceEnglish]),
  ],
  applyLanguageToLoginWindow: true,
  autoTime: true,
  ntpServer: 'pool.ntp.org',
  manualDateTimeOffsetMs: 0,
  autoTimeZone: true,
  timeZone: localZone(),
};
export const validServer = (s: string) =>
  s.length <= 253 &&
  s.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part));
export function readTimeLocale(raw: unknown, base = TIME_LOCALE): TimeLocale {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const r: Record<string, unknown> = Object.fromEntries(Object.entries(raw));
  const flag = (key: keyof TimeLocale) =>
    typeof r[key] === 'boolean' ? r[key] === true : base[key] === true;
  const region = pick(REGIONS, r.region, base.region);
  const languages = Array.isArray(r.preferredLanguages)
    ? [
        ...new Set(
          r.preferredLanguages
            .slice(0, 10)
            // English had no variants once; it is that of the region.
            .map((lang: unknown) =>
              lang === 'en'
                ? englishOf(region)
                : typeof lang === 'string'
                  ? languageFor(lang)
                  : undefined,
            )
            .filter(isLanguage),
        ),
      ]
    : [];
  const offset = r.manualDateTimeOffsetMs;
  const next: TimeLocale = {
    autoTime: flag('autoTime'),
    autoTimeZone: flag('autoTimeZone'),
    ntpServer:
      typeof r.ntpServer === 'string' && validServer(r.ntpServer) ? r.ntpServer : base.ntpServer,
    manualDateTimeOffsetMs:
      typeof offset === 'number' &&
      Number.isSafeInteger(offset) &&
      Math.abs(offset) <= 3155760000000
        ? offset
        : base.manualDateTimeOffsetMs,
    is24HourTime: flag('is24HourTime'),
    show24HourOnLockScreen: flag('show24HourOnLockScreen'),
    timeZone: validZone(r.timeZone) ? r.timeZone : base.timeZone,
    preferredLanguages: languages.length ? languages : base.preferredLanguages,
    applyLanguageToLoginWindow: flag('applyLanguageToLoginWindow'),
    region,
    calendar: pick(CALENDARS, r.calendar, base.calendar),
    measurementSystem: pick(['metric', 'uk', 'us'], r.measurementSystem, base.measurementSystem),
    temperatureUnit: pick(['celsius', 'fahrenheit'], r.temperatureUnit, base.temperatureUnit),
    firstDayOfWeek: pick([1, 6, 7], r.firstDayOfWeek, base.firstDayOfWeek),
    dateFormat: pick(DATES, r.dateFormat, base.dateFormat),
    numberFormat: pick(NUMBERS, r.numberFormat, base.numberFormat),
  };
  return JSON.stringify(next) === JSON.stringify(base) ? base : next;
}
export function updateTimeLocale(base: TimeLocale, patch: Partial<TimeLocale>) {
  const defaults =
    patch.region && patch.region !== base.region && REGIONS.includes(patch.region)
      ? regionalDefaults(patch.region)
      : {};
  return readTimeLocale(
    {
      ...base,
      ...defaults,
      ...patch,
      ...(patch.is24HourTime !== undefined ? { show24HourOnLockScreen: patch.is24HourTime } : {}),
      ...(patch.autoTimeZone ? { timeZone: localZone() } : {}),
      ...(patch.autoTime ? { manualDateTimeOffsetMs: 0 } : {}),
    },
    base,
  );
}
