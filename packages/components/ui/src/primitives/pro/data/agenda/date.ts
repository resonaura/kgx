/* SPDX-License-Identifier: Apache-2.0. */
import {
  CalendarDate,
  CalendarDateTime,
  firstDayIndex,
  parseDate,
  parseDateTime,
  today,
  weekdayOf,
  type DateValue,
  type WeekdayName,
} from '../../../date/model.js';
import { fillText, type Say } from '../../../provider/language.js';
import type { AgendaDateInput, AgendaLabels, AgendaNow } from './types.js';

export const agendaLabels = (say: Say): AgendaLabels => ({
  today: say('Today'),
  allDay: say('all-day'),
  allDayCount: (count) => (count === 1 ? say('1 event') : say('{count} events', { count })),
  more: (count) => say('{count} more', { count }),
  expandAllDay: say('Expand all-day events'),
  collapseAllDay: say('Collapse all-day events'),
  views: {
    day: say('Day'),
    '3day': say('3-Day'),
    week: say('Week'),
    month: say('Month'),
    year: say('Year'),
  },
});

export const DEFAULT_AGENDA_LABELS: AgendaLabels = agendaLabels(fillText);

export function resolveLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getZonedParts(
  date: Date,
  timeZone: string,
): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const read = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? '0');
    return {
      year: read('year'),
      month: read('month'),
      day: read('day'),
      hour: read('hour') % 24,
      minute: read('minute'),
    };
  } catch {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
    };
  }
}

export function nowInTimeZone(timeZone: string): AgendaNow {
  const parts = getZonedParts(new Date(), timeZone);
  return {
    today: new CalendarDate(parts.year, parts.month, parts.day),
    minutes: parts.hour * 60 + parts.minute,
  };
}

export function todayInTimeZone(timeZone: string): CalendarDate {
  return nowInTimeZone(timeZone).today;
}

export function toCalendarDateOnly(dt: {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}): CalendarDate {
  return new CalendarDate(dt.year, dt.month, dt.day);
}

export function toCalendarDateValue(input: DateValue | undefined, timeZone: string): CalendarDate {
  if (input === undefined) return todayInTimeZone(timeZone);
  if (input instanceof CalendarDate) return toCalendarDateOnly(input);
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
    if (match) return new CalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
    if (/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)) {
      const d = new Date(trimmed);
      if (!Number.isNaN(d.getTime())) {
        const p = getZonedParts(d, timeZone);
        return new CalendarDate(p.year, p.month, p.day);
      }
    }
    return parseDate(trimmed);
  }
  return new CalendarDate(input.year, input.month, input.day);
}

export function toCalendarDateTime(input: AgendaDateInput, timeZone: string): CalendarDateTime {
  if (input instanceof CalendarDateTime) return input;
  if (input instanceof CalendarDate) {
    return new CalendarDateTime(input.year, input.month, input.day, 0, 0, 0);
  }
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      const t = today();
      return new CalendarDateTime(t.year, t.month, t.day, 0, 0, 0);
    }
    const p = getZonedParts(input, timeZone);
    return new CalendarDateTime(p.year, p.month, p.day, p.hour, p.minute, 0);
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)) {
      const d = new Date(trimmed);
      if (!Number.isNaN(d.getTime())) {
        const p = getZonedParts(d, timeZone);
        return new CalendarDateTime(p.year, p.month, p.day, p.hour, p.minute, 0);
      }
    }
    return parseDateTime(trimmed);
  }
  const maybeTime = input as {
    readonly hour?: number;
    readonly minute?: number;
    readonly second?: number;
  };
  return new CalendarDateTime(
    input.year,
    input.month,
    input.day,
    maybeTime.hour ?? 0,
    maybeTime.minute ?? 0,
    maybeTime.second ?? 0,
  );
}

export function isSameCalendarDay(
  a: { readonly year: number; readonly month: number; readonly day: number },
  b: { readonly year: number; readonly month: number; readonly day: number },
): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

export function isSameCalendarMonth(
  a: { readonly year: number; readonly month: number },
  b: { readonly year: number; readonly month: number },
): boolean {
  return a.year === b.year && a.month === b.month;
}

export function isWeekendDate(d: CalendarDate): boolean {
  const dow = weekdayOf(d.year, d.month, d.day);
  return dow === 0 || dow === 6;
}

function defaultWeekStartForLocale(locale?: string): number {
  if (!locale) return 0;
  try {
    const IntlLocale = (
      Intl as {
        readonly Locale?: new (tag: string) => {
          readonly weekInfo?: { readonly firstDay?: number };
          readonly getWeekInfo?: () => { readonly firstDay?: number };
        };
      }
    ).Locale;
    if (IntlLocale) {
      const loc = new IntlLocale(locale);
      const info = loc.getWeekInfo?.() ?? loc.weekInfo;
      if (info?.firstDay) return info.firstDay % 7;
    }
  } catch {
    // Fallback to Sunday when Intl.Locale weekInfo is unavailable.
  }
  return 0;
}

export function startOfWeekDate(
  date: CalendarDate,
  locale?: string,
  firstDayOfWeek?: WeekdayName,
): CalendarDate {
  const startDow =
    firstDayOfWeek !== undefined
      ? firstDayIndex(firstDayOfWeek)
      : defaultWeekStartForLocale(locale);
  const dow = weekdayOf(date.year, date.month, date.day);
  const diff = (dow - startDow + 7) % 7;
  return date.subtract({ days: diff });
}

export function clampToEndOfDay(start: CalendarDateTime, end: CalendarDateTime): CalendarDateTime {
  const nextMidnight = start
    .set({ hour: 0, minute: 0, second: 0, millisecond: 0 })
    .add({ days: 1 });
  return end.compare(nextMidnight) > 0 ? nextMidnight : end;
}

export function minutesToDateTime(now: AgendaNow): CalendarDateTime {
  return new CalendarDateTime(
    now.today.year,
    now.today.month,
    now.today.day,
    Math.floor(now.minutes / 60),
    now.minutes % 60,
    0,
  );
}

export function snapPixelsToMinutes(
  deltaPx: number,
  pxPerMinute: number,
  snapMinutes: number,
): number {
  const stepPx = snapMinutes * pxPerMinute;
  if (stepPx <= 0) return 0;
  return Math.round(deltaPx / stepPx) * stepPx;
}

export function formatHourCycleOption(hourCycle?: 12 | 24): { readonly hourCycle?: 'h12' | 'h23' } {
  return hourCycle ? { hourCycle: hourCycle === 24 ? 'h23' : 'h12' } : {};
}
