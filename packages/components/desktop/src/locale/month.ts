/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { systemLocale } from './system.js';
import type { TimeLocale } from './state.js';
export function weekdaysFor(system: TimeLocale, first: number) {
  const f = new Intl.DateTimeFormat(systemLocale(system), { weekday: 'narrow', timeZone: 'UTC' });
  return Array.from({ length: 7 }, (_, i) => f.format(Date.UTC(2023, 0, 1 + i + first)));
}
export function buildMonthWeeks(
  year: number,
  monthIndex: number,
  first: number,
): readonly (readonly (number | null)[])[] {
  const firstDow = (new Date(Date.UTC(year, monthIndex, 1)).getUTCDay() + 7 - first) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: (number | null)[] = Array.from({ length: firstDow }, () => null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (readonly (number | null)[])[] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}
