/* SPDX-License-Identifier: Apache-2.0. */
import { CalendarDate } from '../../../date/model.js';
import { clampToEndOfDay, isSameCalendarDay, toCalendarDateOnly } from './date.js';
import type {
  AgendaAllDayLayoutItem,
  AgendaEventLayout,
  AgendaMonthRowLayout,
  NormalizedAgendaEvent,
} from './types.js';

function compareAllDayOrder(a: NormalizedAgendaEvent, b: NormalizedAgendaEvent): number {
  return a.start.compare(b.start) || b.end.compare(a.end);
}

/**
 * Connected-component interval packing for overlapping timed events.
 * Groups transitively overlapping events and assigns each to the earliest free column.
 */
export function computeOverlapLayouts(
  events: readonly NormalizedAgendaEvent[],
  snapMinutes: number,
): ReadonlyMap<string, AgendaEventLayout> {
  const result = new Map<string, AgendaEventLayout>();
  const timed = events.filter((ev) => !ev.isAllDay);
  const clampedEndMap = new Map(
    timed.map((ev) => {
      const minEnd = ev.start.add({ minutes: snapMinutes });
      const effectiveEnd = ev.end.compare(minEnd) < 0 ? minEnd : ev.end;
      return [ev.id, clampToEndOfDay(ev.start, effectiveEnd)] as const;
    }),
  );
  const endOf = (ev: NormalizedAgendaEvent) => clampedEndMap.get(ev.id) ?? ev.end;
  const overlaps = (a: NormalizedAgendaEvent, b: NormalizedAgendaEvent): boolean =>
    a.start.compare(endOf(b)) < 0 && b.start.compare(endOf(a)) < 0;

  const visited = new Set<string>();
  for (const seed of timed) {
    if (visited.has(seed.id)) continue;
    const group: NormalizedAgendaEvent[] = [seed];
    visited.add(seed.id);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const candidate of timed) {
        if (!visited.has(candidate.id) && group.some((member) => overlaps(member, candidate))) {
          group.push(candidate);
          visited.add(candidate.id);
          expanded = true;
        }
      }
    }

    group.sort((a, b) => a.start.compare(b.start));
    const columns: NormalizedAgendaEvent[][] = [];
    for (const ev of group) {
      let placed = false;
      for (let col = 0; col < columns.length; col++) {
        const last = columns[col]![columns[col]!.length - 1]!;
        if (endOf(last).compare(ev.start) <= 0) {
          columns[col]!.push(ev);
          result.set(ev.id, { columnIndex: col, totalColumns: 0 });
          placed = true;
          break;
        }
      }
      if (!placed) {
        columns.push([ev]);
        result.set(ev.id, { columnIndex: columns.length - 1, totalColumns: 0 });
      }
    }
    for (const ev of group) {
      const entry = result.get(ev.id);
      if (entry)
        result.set(ev.id, { columnIndex: entry.columnIndex, totalColumns: columns.length });
    }
  }
  return result;
}

/** Packs all-day events across `renderedDays` into non-overlapping horizontal rows. */
export function computeAllDayLayout(
  allDayEvents: readonly NormalizedAgendaEvent[],
  days: readonly CalendarDate[],
): readonly AgendaAllDayLayoutItem[] {
  if (days.length === 0) return [];
  const firstDay = days[0]!;
  const maxIdx = days.length - 1;
  const items: AgendaAllDayLayoutItem[] = [];
  const rowEnds: number[] = [];

  for (const ev of [...allDayEvents].sort(compareAllDayOrder)) {
    const startDate = toCalendarDateOnly(ev.start);
    const endDate = toCalendarDateOnly(ev.end);
    const colStart = Math.max(0, findDayOffset(firstDay, startDate));
    const colEnd = Math.min(maxIdx, findDayOffset(firstDay, endDate));
    if (colStart > maxIdx || colEnd < 0 || colEnd < colStart) continue;
    const colSpan = colEnd - colStart + 1;
    let row = 0;
    while (row < rowEnds.length && !(rowEnds[row]! < colStart)) {
      row++;
    }
    rowEnds[row] = colStart + colSpan - 1;
    items.push({ event: ev, colStart, colSpan, row });
  }
  return items;
}

function findDayOffset(origin: CalendarDate, target: CalendarDate): number {
  const originMs = Date.UTC(origin.year, origin.month - 1, origin.day);
  const targetMs = Date.UTC(target.year, target.month - 1, target.day);
  return Math.round((targetMs - originMs) / 86_400_000);
}

export function computeAllDayCountPerDay(
  allDayEvents: readonly NormalizedAgendaEvent[],
  days: readonly CalendarDate[],
): readonly number[] {
  return days.map(
    (day) =>
      allDayEvents.filter((ev) => {
        const s = toCalendarDateOnly(ev.start);
        const e = toCalendarDateOnly(ev.end);
        return s.compare(day) <= 0 && e.compare(day) >= 0;
      }).length,
  );
}

/** Computes multi-day all-day spanning bars for one 7-day month row. */
export function computeMonthRowLayout(
  events: readonly NormalizedAgendaEvent[],
  week: readonly CalendarDate[],
): AgendaMonthRowLayout {
  if (week.length === 0) return { items: [], rowCount: 0, rowCountPerCol: [] };
  const weekStart = week[0]!;
  const weekEnd = week[week.length - 1]!;

  const spanning = [...events].sort(compareAllDayOrder).filter((ev) => {
    if (!ev.isAllDay) return false;
    const s = toCalendarDateOnly(ev.start);
    const e = toCalendarDateOnly(ev.end);
    if (e.compare(weekStart) < 0 || s.compare(weekEnd) > 0) return false;
    const clampedStart = s.compare(weekStart) < 0 ? weekStart : s;
    const clampedEnd = e.compare(weekEnd) > 0 ? weekEnd : e;
    const startIdx = week.findIndex((d) => isSameCalendarDay(d, clampedStart));
    let endIdx = startIdx;
    for (let i = startIdx; i >= 0 && i < week.length && week[i]!.compare(clampedEnd) <= 0; i++) {
      endIdx = i;
    }
    return startIdx >= 0 && endIdx - startIdx >= 1;
  });

  const items: AgendaAllDayLayoutItem[] = [];
  const rowEnds: number[] = [];

  for (const ev of spanning) {
    const s = toCalendarDateOnly(ev.start);
    const e = toCalendarDateOnly(ev.end);
    const clampedStart = s.compare(weekStart) < 0 ? weekStart : s;
    const clampedEnd = e.compare(weekEnd) > 0 ? weekEnd : e;
    let colStart = 0;
    for (let i = 0; i < week.length; i++) {
      if (isSameCalendarDay(week[i]!, clampedStart)) {
        colStart = i;
        break;
      }
    }
    let colEnd = colStart;
    for (let i = colStart; i < week.length && week[i]!.compare(clampedEnd) <= 0; i++) {
      colEnd = i;
    }
    const colSpan = colEnd - colStart + 1;
    let row = 0;
    while (row < rowEnds.length && !(rowEnds[row]! < colStart)) {
      row++;
    }
    rowEnds[row] = colStart + colSpan - 1;
    items.push({ event: ev, colStart, colSpan, row });
  }

  const rowCountPerCol = Array.from({ length: week.length }, () => 0);
  for (const item of items) {
    for (let col = item.colStart; col < item.colStart + item.colSpan; col++) {
      rowCountPerCol[col] = Math.max(rowCountPerCol[col] ?? 0, item.row + 1);
    }
  }

  return { items, rowCount: rowEnds.length, rowCountPerCol };
}

export function computePerCellEvents(
  events: readonly NormalizedAgendaEvent[],
  date: CalendarDate,
  week: readonly CalendarDate[],
): readonly NormalizedAgendaEvent[] {
  const spanningIds = new Set(
    computeMonthRowLayout(events, week).items.map((item) => item.event.id),
  );
  return events.filter((ev) => {
    if (spanningIds.has(ev.id)) return false;
    const s = toCalendarDateOnly(ev.start);
    const e = toCalendarDateOnly(ev.end);
    return s.compare(date) <= 0 && e.compare(date) >= 0;
  });
}
