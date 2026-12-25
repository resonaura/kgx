/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { lastOf, type Frequency, type Rule, type RuleDay } from './rule.js';
import { DAY, dayOf, HOUR, MINUTE, weekdayOf } from './zone.js';

const UNIT = { weekly: 7 * DAY, daily: DAY, hourly: HOUR, minutely: MINUTE, secondly: 1000 };
/** A rule may never come true, such as the 31st of February. It is looked for this many turns. */
const PATIENCE = 20_000;

const yearStart = (year: number): number => Date.UTC(year, 0, 1);
const mod = (value: number, by: number): number => ((value % by) + by) % by;

/** The first day of week 1: the first week with four days or more in the year. */
function firstWeek(year: number, weekStart: number): number {
  const first = yearStart(year);
  const into = mod(weekdayOf(first) - weekStart, 7);
  return first + (into <= 3 ? -into : 7 - into) * DAY;
}

/** Whether a list has a number, counted from the beginning or from the end. */
const has = (list: readonly number[] | undefined, at: number, all: number): boolean =>
  !list || list.includes(at) || list.includes(at - all - 1);

function isWeek(day: number, { weeks, weekStart }: Rule): boolean {
  if (!weeks) return true;
  const year = new Date(day).getUTCFullYear();
  // The first days of January and the last ones of December may be in a week of the other year.
  const own = [year + 1, year, year - 1].find((one) => firstWeek(one, weekStart) <= day) ?? year;
  const first = firstWeek(own, weekStart);
  const all = (firstWeek(own + 1, weekStart) - first) / (7 * DAY);
  return has(weeks, Math.floor((day - first) / (7 * DAY)) + 1, all);
}

function isWeekday(day: number, days: readonly RuleDay[] | undefined, inMonth: boolean): boolean {
  if (!days) return true;
  const date = new Date(day);
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()];
  const first = inMonth ? Date.UTC(year, month, 1) : yearStart(year);
  const end = inMonth ? Date.UTC(year, month + 1, 1) : yearStart(year + 1);
  const before = Math.floor((day - first) / (7 * DAY)) + 1;
  const after = Math.floor((end - DAY - day) / (7 * DAY)) + 1;
  return days.some(
    (one) =>
      one.day === weekdayOf(day) &&
      (one.nth === undefined || one.nth === before || one.nth === -after),
  );
}

function isDay(day: number, rule: Rule): boolean {
  const date = new Date(day);
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()];
  if (rule.months && !rule.months.includes(month + 1)) return false;
  const inMonth =
    rule.every === 'monthly' || (rule.every === 'yearly' && rule.months !== undefined);
  return (
    has(rule.monthDays, date.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate()) &&
    has(
      rule.yearDays,
      (day - yearStart(year)) / DAY + 1,
      (yearStart(year + 1) - yearStart(year)) / DAY,
    ) &&
    isWeekday(day, rule.days, inMonth) &&
    isWeek(day, rule)
  );
}

/** What a rule leaves open comes from the first time: its day, its hour, its minute. */
function filled(start: number, rule: Rule): Rule {
  const date = new Date(start);
  const { every, months, weeks, yearDays, monthDays, days } = rule;
  const open = !yearDays && !monthDays && !days;
  const own = {
    ...(open && every === 'yearly' && !weeks
      ? { monthDays: [date.getUTCDate()], months: months ?? [date.getUTCMonth() + 1] }
      : {}),
    ...(open && every === 'monthly' ? { monthDays: [date.getUTCDate()] } : {}),
    ...(open && (every === 'weekly' || weeks) ? { days: [{ day: date.getUTCDay() }] } : {}),
  };
  const long = !['hourly', 'minutely', 'secondly'].includes(every);
  return {
    ...rule,
    ...own,
    ...(long && !rule.hours ? { hours: [date.getUTCHours()] } : {}),
    ...((long || every === 'hourly') && !rule.minutes ? { minutes: [date.getUTCMinutes()] } : {}),
    ...(every !== 'secondly' && !rule.seconds ? { seconds: [date.getUTCSeconds()] } : {}),
  };
}

/** Where a turn of the rule begins and ends: a year, a month, a week and so on. */
function turn(start: number, rule: Rule, at: number): readonly [number, number] {
  const date = new Date(start);
  const step = at * rule.interval;
  if (rule.every === 'yearly') {
    const year = date.getUTCFullYear() + step;
    return [yearStart(year), yearStart(year + 1)];
  }
  if (rule.every === 'monthly') {
    const month = date.getUTCMonth() + step;
    return [
      Date.UTC(date.getUTCFullYear(), month, 1),
      Date.UTC(date.getUTCFullYear(), month + 1, 1),
    ];
  }
  const unit = UNIT[rule.every];
  const first =
    rule.every === 'weekly'
      ? dayOf(start) - mod(weekdayOf(start) - rule.weekStart, 7) * DAY
      : Math.floor(start / unit) * unit;
  return [first + step * unit, first + (step + 1) * unit];
}

/** The turn that has this time, or one a little before it. */
function turnAt(start: number, rule: Rule, wall: number): number {
  if (wall <= start) return 0;
  const [a, b] = [new Date(start), new Date(wall)];
  const years = b.getUTCFullYear() - a.getUTCFullYear();
  const steps =
    rule.every === 'yearly'
      ? years
      : rule.every === 'monthly'
        ? years * 12 + b.getUTCMonth() - a.getUTCMonth()
        : Math.floor((wall - start) / UNIT[rule.every]);
  return Math.max(0, Math.floor(steps / rule.interval) - 1);
}

const SHORT: readonly Frequency[] = ['hourly', 'minutely', 'secondly'];

function inTurn([from, to]: readonly [number, number], rule: Rule): readonly number[] {
  const { hours, minutes, seconds, positions } = rule;
  const found: number[] = [];
  const short = SHORT.includes(rule.every);
  for (let day = dayOf(from); day < to; day += DAY) {
    if (!isDay(day, rule)) continue;
    const now = new Date(from);
    for (const hour of short ? [now.getUTCHours()] : (hours ?? [])) {
      if (hours && !hours.includes(hour)) continue;
      const all = rule.every === 'minutely' || rule.every === 'secondly';
      for (const minute of all ? [now.getUTCMinutes()] : (minutes ?? [])) {
        if (minutes && !minutes.includes(minute)) continue;
        for (const second of rule.every === 'secondly' ? [now.getUTCSeconds()] : (seconds ?? [])) {
          if (seconds && !seconds.includes(second)) continue;
          found.push(day + hour * HOUR + minute * MINUTE + second * 1000);
        }
      }
    }
  }
  if (!positions) return found;
  return found.filter((_, at) => has(positions, at + 1, found.length));
}

/**
 * The wall times of a rule that begins at `start`, in their order. Those before `from` may be left
 * out. The first time always belongs to them, as programs do it with a start that is no part of
 * its own rule.
 */
export function* repeated(start: number, given: Rule, from: number = start): Generator<number> {
  const rule = filled(start, given);
  const last = rule.until === undefined ? Infinity : lastOf(rule.until);
  const { count = Infinity } = rule;
  let left = count - 1;
  if (start >= from || count !== Infinity) yield start;
  let at = count === Infinity ? turnAt(start, rule, from) : 0;
  for (let idle = 0; idle < PATIENCE && left > 0; at += 1, idle += 1) {
    const span = turn(start, rule, at);
    if (span[0] > last || span[0] > MOST) return;
    const [day, next] = [dayOf(span[0]), dayOf(span[0]) + DAY];
    if (SHORT.includes(rule.every) && !isDay(day, rule)) {
      // The rest of a day that does not count is passed over at once.
      at = Math.max(
        at,
        Math.floor((next - span[0]) / (span[1] - span[0]) / rule.interval) + at - 1,
      );
      continue;
    }
    for (const wall of inTurn(span, rule)) {
      if (wall <= start) continue;
      if (wall > last || left <= 0) return;
      idle = 0;
      left -= 1;
      if (wall >= from || count !== Infinity) yield wall;
    }
  }
}
/** The end of what a date can say. */
const MOST = Date.UTC(9999, 0, 1);
