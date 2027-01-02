/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useClock } from '@kgx/shell';
import { fillText, UiLanguageProvider, type Say, type UiLanguage } from '@kgx/ui';
import { languageOf, isMessage, say } from './messages.js';
import { useWords } from './languages/load.js';
import { loadWords } from './languages/words.js';
import { TIME_LOCALE, updateTimeLocale, type TimeLocale } from './state.js';
import { wallDate } from './zones.js';
import type { SettingsPort } from '../core/settings.js';

// Project the persisted shell store. Use a process-wide Symbol singleton so standalone bundled
// `.app` programs share the exact same React Context instance as `yuzu-host`'s `<Themed>`.
const TIME_LOCALE_CTX_KEY = Symbol.for('kgx.desktop.systemTimeLocaleStore');
const existingLocaleCtx: unknown = Reflect.get(globalThis, TIME_LOCALE_CTX_KEY);
export const systemTimeLocaleStore: React.Context<TimeLocale> =
  typeof existingLocaleCtx === 'object' && existingLocaleCtx !== null && 'Provider' in existingLocaleCtx
    ? (existingLocaleCtx as React.Context<TimeLocale>)
    : (() => {
        const ctx = React.createContext(TIME_LOCALE);
        Reflect.set(globalThis, TIME_LOCALE_CTX_KEY, ctx);
        return ctx;
      })();
export const useSystemTimeLocale = () => React.useContext(systemTimeLocaleStore);
export function SystemTimeLocaleProvider({
  value,
  children,
}: {
  value: TimeLocale;
  children: React.ReactNode;
}) {
  const languages = value.preferredLanguages;
  const words = useWords();
  React.useEffect(() => void loadWords(languages), [languages]);
  const language = React.useMemo<UiLanguage>(() => {
    const speak: Say = (text, values) =>
      isMessage(text) ? say(languages, text, values) : fillText(text, values);
    return { locale: systemLocale(value), say: speak };
  }, [languages, value.region, words]);
  return React.createElement(
    systemTimeLocaleStore.Provider,
    { value },
    React.createElement(UiLanguageProvider, { value: language }, children),
  );
}
export const changeTime = (
  change: SettingsPort['change'],
  base: TimeLocale,
  patch: Partial<TimeLocale>,
) => change({ wishes: { timeLocale: updateTimeLocale(base, patch) } });
/** Numbers and dates go by the region, whichever variant of a language the words are in. */
export function systemLocale(s: TimeLocale): string {
  // An engine that does not know a language would answer in that of the machine.
  const known = s.preferredLanguages.find(
    (tag) => Intl.DateTimeFormat.supportedLocalesOf(tag).length > 0,
  );
  const { language, script } = new Intl.Locale(known ?? 'en');
  return [language, script, s.region].filter(Boolean).join('-');
}
export const offsetMs = (s: TimeLocale) => (s.autoTime ? 0 : s.manualDateTimeOffsetMs);
export function useSystemNow(seconds = false) {
  const s = useSystemTimeLocale();
  const offset = offsetMs(s);
  const tick = useClock(seconds || offset % 60000 !== 0);
  return React.useMemo(() => new Date(tick.getTime() + offset), [tick, offset]);
}
export function formatSystemTime(
  s: TimeLocale,
  now: Date,
  options: {
    lock?: boolean;
    period?: boolean;
    seconds?: boolean;
    zone?: string;
    flash?: boolean;
  } = {},
) {
  const full = options.lock ? s.show24HourOnLockScreen : s.is24HourTime;
  return new Intl.DateTimeFormat(systemLocale(s), {
    timeZone: 'UTC',
    hour: full ? '2-digit' : 'numeric',
    minute: '2-digit',
    second: options.seconds ? '2-digit' : undefined,
    hourCycle: full ? 'h23' : 'h12',
  })
    .formatToParts(wallDate(now, options.zone ?? s.timeZone))
    .filter((p) => p.type !== 'dayPeriod' || options.period !== false)
    .map((p) => {
      if (p.type === 'dayPeriod') {
        const cleaned = p.value.replaceAll('.', '').trim();
        if (/^[ap]m$/i.test(cleaned)) return cleaned.toUpperCase();
      }
      return options.flash && now.getSeconds() % 2 && p.type === 'literal'
        ? p.value.replaceAll(':', '\u2008')
        : p.value;
    })
    .join('')
    .trim();
}
export function formatSystemDate(s: TimeLocale, now: Date, options?: Intl.DateTimeFormatOptions) {
  const date = wallDate(now, s.timeZone);
  const common = { timeZone: 'UTC', calendar: s.calendar };
  if (!options && s.dateFormat !== 'regional') {
    const parts = new Intl.DateTimeFormat(systemLocale(s), {
      ...common,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const value = (key: string) => parts.find((p) => p.type === key)?.value;
    const [y, m, d] = ['year', 'month', 'day'].map(value);
    const fields =
      s.dateFormat === 'iso'
        ? [y, m, d].join('-')
        : s.dateFormat === 'dmy'
          ? [d, m, y].join('.')
          : [m, d, y].join('/');
    return [value('era'), fields].filter(Boolean).join(' ');
  }
  return new Intl.DateTimeFormat(systemLocale(s), {
    ...(options ?? { dateStyle: 'short' }),
    ...common,
  }).format(date);
}
/** Formats a time on a wall, which is kept as if it were UTC, with the hours of the person. */
export const wallFormat = (s: TimeLocale, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(systemLocale(s), {
    ...options,
    ...(options.hour || options.timeStyle
      ? { hourCycle: s.is24HourTime ? ('h23' as const) : ('h12' as const) }
      : {}),
    calendar: s.calendar,
    timeZone: 'UTC',
  });
/** A moment in the zone, the calendar and the hours of the person. */
export const formatMoment = (s: TimeLocale, at: number, options: Intl.DateTimeFormatOptions) =>
  wallFormat(s, options).format(wallDate(new Date(at), s.timeZone));
export function formatSystemNumber(
  s: TimeLocale,
  n: number,
  options: Intl.NumberFormatOptions = {},
) {
  const f = new Intl.NumberFormat(systemLocale(s), options);
  if (s.numberFormat === 'regional') return f.format(n);
  const [decimal, group] =
    s.numberFormat === 'decimal'
      ? ['.', ',']
      : s.numberFormat === 'comma'
        ? [',', '.']
        : [',', '\u00a0'];
  return f
    .formatToParts(n)
    .map((p) => (p.type === 'group' ? group : p.type === 'decimal' ? decimal : p.value))
    .join('');
}
export const formatTemperature = (s: TimeLocale, celsius: number) =>
  formatSystemNumber(s, s.temperatureUnit === 'fahrenheit' ? celsius * 1.8 + 32 : celsius, {
    style: 'unit',
    unit: s.temperatureUnit,
    maximumFractionDigits: 0,
  });
export function formatMeasurement(
  s: TimeLocale,
  value: number,
  kind: 'distance' | 'speed' | 'rain' | 'mass' | 'pressure',
  digits = kind === 'rain' ? 2 : 1,
) {
  // Intl has no name for the units of a barometer.
  if (kind === 'pressure')
    return s.measurementSystem === 'us'
      ? formatSystemNumber(s, value / 33.8638866667, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }) + ' inHg'
      : formatSystemNumber(s, value, { maximumFractionDigits: 0 }) +
          (languageOf(s.preferredLanguages) === 'ru' ? ' гПа' : ' hPa');
  const metric = s.measurementSystem === 'metric',
    us = s.measurementSystem === 'us';
  const [unit, n] = {
    distance: metric ? ['kilometer', value] : ['mile', value / 1.609344],
    speed: metric ? ['kilometer-per-hour', value] : ['mile-per-hour', value / 1.609344],
    rain: us ? ['inch', value / 25.4] : ['millimeter', value],
    mass: metric ? ['kilogram', value] : ['pound', value / 0.45359237],
  }[kind] as [string, number];
  return formatSystemNumber(s, n, {
    style: 'unit',
    unit,
    maximumFractionDigits: digits,
  });
}
/** Rain without needless digits: whole millimetres, or hundredths of an inch. */
export const formatRain = (s: TimeLocale, mm: number) =>
  formatMeasurement(s, mm, 'rain', s.measurementSystem === 'us' ? 2 : 0);
/** Yesterday, today or tomorrow, as a word that stands first. */
export function dayName(s: TimeLocale, days: number): string {
  const [first = '', ...rest] = relativeTime(s, days, 'day');
  return first.toLocaleUpperCase(systemLocale(s)) + rest.join('');
}
export const relativeTime = (s: TimeLocale, n: number, unit: Intl.RelativeTimeFormatUnit) =>
  new Intl.RelativeTimeFormat(systemLocale(s), { numeric: 'auto' }).format(n, unit);
