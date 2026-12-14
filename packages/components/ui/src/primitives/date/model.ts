/* SPDX-License-Identifier: Apache-2.0. */

export type WeekdayName = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

const WEEKDAY_INDEX: Readonly<Record<WeekdayName, number>> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export function pad2(value: number): string {
  return String(Math.trunc(value)).padStart(2, '0');
}

export function pad4(value: number): string {
  return String(Math.trunc(value)).padStart(4, '0');
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function firstDayIndex(day?: WeekdayName): number {
  return day ? WEEKDAY_INDEX[day] : 0;
}

export interface CalendarDateLike {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export interface TimeLike {
  readonly hour: number;
  readonly minute: number;
  readonly second?: number;
  readonly millisecond?: number;
}

export class CalendarDate implements CalendarDateLike {
  readonly year: number;
  readonly month: number;
  readonly day: number;

  constructor(year: number, month: number, day: number) {
    const d = new Date(Date.UTC(year, month - 1, day));
    this.year = d.getUTCFullYear();
    this.month = d.getUTCMonth() + 1;
    this.day = d.getUTCDate();
  }

  compare(other: CalendarDateLike): number {
    if (this.year !== other.year) return this.year - other.year;
    if (this.month !== other.month) return this.month - other.month;
    return this.day - other.day;
  }

  equals(other: CalendarDateLike | null | undefined): boolean {
    return other != null && this.compare(other) === 0;
  }

  add(delta: {
    readonly years?: number;
    readonly months?: number;
    readonly days?: number;
  }): CalendarDate {
    const year = this.year + (delta.years ?? 0);
    const monthIndex = this.month - 1 + (delta.months ?? 0);
    const base = new Date(Date.UTC(year, monthIndex, 1));
    const maxDay = daysInMonth(base.getUTCFullYear(), base.getUTCMonth() + 1);
    const clampedDay = Math.min(this.day, maxDay);
    return new CalendarDate(
      base.getUTCFullYear(),
      base.getUTCMonth() + 1,
      clampedDay + (delta.days ?? 0),
    );
  }

  subtract(delta: {
    readonly years?: number;
    readonly months?: number;
    readonly days?: number;
  }): CalendarDate {
    return this.add({
      years: -(delta.years ?? 0),
      months: -(delta.months ?? 0),
      days: -(delta.days ?? 0),
    });
  }

  set(fields: Partial<CalendarDateLike>): CalendarDate {
    const y = fields.year ?? this.year;
    const m = Math.max(1, Math.min(12, fields.month ?? this.month));
    const maxDay = daysInMonth(y, m);
    const d = Math.max(1, Math.min(maxDay, fields.day ?? this.day));
    return new CalendarDate(y, m, d);
  }

  toDate(timeZone?: string): Date {
    void timeZone;
    return new Date(Date.UTC(this.year, this.month - 1, this.day, 12, 0, 0));
  }

  toString(): string {
    return `${pad4(this.year)}-${pad2(this.month)}-${pad2(this.day)}`;
  }
}

export class Time implements TimeLike {
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly millisecond: number;

  constructor(hour = 0, minute = 0, second = 0, millisecond = 0) {
    this.hour = ((Math.trunc(hour) % 24) + 24) % 24;
    this.minute = ((Math.trunc(minute) % 60) + 60) % 60;
    this.second = ((Math.trunc(second) % 60) + 60) % 60;
    this.millisecond = ((Math.trunc(millisecond) % 1000) + 1000) % 1000;
  }

  compare(other: TimeLike): number {
    if (this.hour !== other.hour) return this.hour - other.hour;
    if (this.minute !== other.minute) return this.minute - other.minute;
    return this.second - (other.second ?? 0);
  }

  set(fields: Partial<TimeLike>): Time {
    return new Time(
      fields.hour ?? this.hour,
      fields.minute ?? this.minute,
      fields.second ?? this.second,
      fields.millisecond ?? this.millisecond,
    );
  }

  toString(): string {
    return `${pad2(this.hour)}:${pad2(this.minute)}:${pad2(this.second)}`;
  }
}

export class CalendarDateTime extends CalendarDate implements TimeLike {
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly millisecond: number;

  constructor(
    year: number,
    month: number,
    day: number,
    hour = 0,
    minute = 0,
    second = 0,
    millisecond = 0,
  ) {
    super(year, month, day);
    const t = new Time(hour, minute, second, millisecond);
    this.hour = t.hour;
    this.minute = t.minute;
    this.second = t.second;
    this.millisecond = t.millisecond;
  }

  override toString(): string {
    return `${super.toString()}T${pad2(this.hour)}:${pad2(this.minute)}:${pad2(this.second)}`;
  }
}

export type DateValue = CalendarDate | CalendarDateTime | CalendarDateLike | string;
export type TimeValue = Time | TimeLike | string;

export interface DateRangeValue {
  readonly start: DateValue;
  readonly end: DateValue;
}

export interface NormalizedDateRange {
  readonly start: CalendarDate;
  readonly end: CalendarDate;
}

export function today(): CalendarDate {
  const now = new Date();
  return new CalendarDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function parseDate(input: DateValue): CalendarDate {
  if (input instanceof CalendarDate) return input;
  if (typeof input === 'object' && input !== null) {
    return new CalendarDate(input.year, input.month, input.day);
  }
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(input.trim());
  if (!match) return today();
  return new CalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function parseDateOptional(input: DateValue | null | undefined): CalendarDate | null {
  if (input == null || input === '') return null;
  return parseDate(input);
}

export function parseDateTime(input: DateValue): CalendarDateTime {
  if (input instanceof CalendarDateTime) return input;
  if (typeof input === 'string') {
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/.exec(
      input.trim(),
    );
    if (match) {
      return new CalendarDateTime(
        Number(match[1]),
        Number(match[2]),
        Number(match[3]),
        Number(match[4] ?? 0),
        Number(match[5] ?? 0),
        Number(match[6] ?? 0),
      );
    }
  }
  const d = parseDate(input);
  return new CalendarDateTime(d.year, d.month, d.day);
}

export function parseTime(input: TimeValue): Time {
  if (input instanceof Time) return input;
  if (typeof input === 'object' && input !== null) {
    return new Time(input.hour, input.minute, input.second ?? 0, input.millisecond ?? 0);
  }
  const match = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/.exec(input.trim());
  if (!match) return new Time(0, 0, 0);
  return new Time(Number(match[1]), Number(match[2]), Number(match[3] ?? 0));
}

export function parseTimeOptional(input: TimeValue | null | undefined): Time | null {
  if (input == null || input === '') return null;
  return parseTime(input);
}

export function isDateOutOfBounds(
  date: CalendarDate,
  minValue?: DateValue,
  maxValue?: DateValue,
): boolean {
  if (minValue !== undefined && date.compare(parseDate(minValue)) < 0) return true;
  if (maxValue !== undefined && date.compare(parseDate(maxValue)) > 0) return true;
  return false;
}

export function buildMonthCells(
  year: number,
  month: number,
  weekStart: WeekdayName = 'sun',
  weeksInMonth?: number,
): readonly CalendarDate[] {
  const startDow = firstDayIndex(weekStart);
  const firstDow = weekdayOf(year, month, 1);
  const lead = (firstDow - startDow + 7) % 7;
  const totalDays = daysInMonth(year, month);
  const rows = weeksInMonth ?? Math.ceil((lead + totalDays) / 7);
  const count = rows * 7;
  const startDate = new CalendarDate(year, month, 1).subtract({ days: lead });
  const cells: CalendarDate[] = [];
  for (let i = 0; i < count; i += 1) {
    cells.push(startDate.add({ days: i }));
  }
  return cells;
}

export function getWeekdayLabels(
  weekStart: WeekdayName = 'sun',
  locale?: string,
): readonly string[] {
  const startDow = firstDayIndex(weekStart);
  const labels: string[] = [];
  const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  // 2023-01-01 was a Sunday.
  for (let i = 0; i < 7; i += 1) {
    const dow = (startDow + i) % 7;
    const d = new Date(Date.UTC(2023, 0, 1 + dow));
    labels.push(fmt.format(d).slice(0, 2));
  }
  return labels;
}

export function formatMonthHeading(
  year: number,
  month: number,
  locale?: string,
  calendar?: string,
): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
      ...(calendar ? { calendar } : {}),
    }).format(new Date(Date.UTC(year, month - 1, 15)));
  } catch {
    return `${pad4(year)}-${pad2(month)}`;
  }
}

export function formatCalendarDate(date: CalendarDate, locale?: string, calendar?: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
      ...(calendar ? { calendar } : {}),
    }).format(date.toDate());
  } catch {
    return date.toString();
  }
}

export function enumerateDatesInRange(
  start: CalendarDate,
  end: CalendarDate,
): readonly CalendarDate[] {
  const [a, b] = start.compare(end) <= 0 ? [start, end] : [end, start];
  const out: CalendarDate[] = [];
  let cursor = a;
  let guard = 0;
  while (cursor.compare(b) <= 0 && guard < 3660) {
    out.push(cursor);
    cursor = cursor.add({ days: 1 });
    guard += 1;
  }
  return out;
}
