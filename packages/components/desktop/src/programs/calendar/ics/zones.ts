/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DAY, HOUR, isZone, MINUTE, offsetAt, wallAt, weekdayOf, writeWall } from '../time/zone.js';
import { writeStamp } from '../time/rule.js';
import type { Component } from './lines.js';

/** Names that other programs have for zones, by those that everybody else uses. */
const OTHER: Readonly<Record<string, string>> = {
  'AUS Eastern Standard Time': 'Australia/Sydney',
  'Arabian Standard Time': 'Asia/Dubai',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'Central Standard Time': 'America/Chicago',
  'China Standard Time': 'Asia/Shanghai',
  'E. South America Standard Time': 'America/Sao_Paulo',
  'Eastern Standard Time': 'America/New_York',
  'FLE Standard Time': 'Europe/Kiev',
  'GMT Standard Time': 'Europe/London',
  'GTB Standard Time': 'Europe/Bucharest',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'India Standard Time': 'Asia/Kolkata',
  'Israel Standard Time': 'Asia/Jerusalem',
  'Mountain Standard Time': 'America/Denver',
  'New Zealand Standard Time': 'Pacific/Auckland',
  'Pacific Standard Time': 'America/Los_Angeles',
  'Romance Standard Time': 'Europe/Paris',
  'Russian Standard Time': 'Europe/Moscow',
  'Singapore Standard Time': 'Asia/Singapore',
  'South Africa Standard Time': 'Africa/Johannesburg',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'Turkey Standard Time': 'Europe/Istanbul',
  'W. Europe Standard Time': 'Europe/Berlin',
};

/** The zone that a file means; null where nobody knows it. */
export function zoneNamed(name: string, zones: readonly Component[]): string | null {
  const own = zones.find(({ lines }) =>
    lines.some((line) => line.name === 'TZID' && line.value === name),
  );
  const said = own?.lines.find((line) => line.name === 'X-LIC-LOCATION')?.value;
  // Some put a path of theirs before the name: `/example.org/20050809/Europe/Berlin`.
  const tail = /[A-Z]\w+\/[A-Z][\w/+-]+$/.exec(name)?.[0];
  return (
    [name, said, OTHER[name], tail].find((one) => one !== undefined && one !== '' && isZone(one)) ??
    null
  );
}

interface Turn {
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

/** When the clocks of a zone are changed between two moments. */
function turns(zone: string, from: number, to: number): readonly Turn[] {
  const found: Turn[] = [];
  let last = offsetAt(from, zone);
  for (let at = from; at < to; at += 7 * DAY) {
    const offset = offsetAt(at + 7 * DAY, zone);
    if (offset === last) continue;
    let [low, high] = [at, at + 7 * DAY];
    while (high - low > MINUTE) {
      const middle = Math.floor((low + high) / 2 / MINUTE) * MINUTE;
      if (offsetAt(middle, zone) === last) low = middle;
      else high = middle;
    }
    found.push({ at: high, from: last, to: offset });
    last = offset;
  }
  return found;
}

function writeOffset(offset: number): string {
  const size = Math.abs(offset);
  const two = (value: number): string => String(Math.floor(value)).padStart(2, '0');
  return `${offset < 0 ? '-' : '+'}${two(size / HOUR)}${two((size % HOUR) / MINUTE)}`;
}

/** On which Sunday of which month: `3;-1` for the last one of March. */
function placeOf({ at, from }: Turn): string {
  const wall = at + from;
  const date = new Date(wall);
  const next = new Date(wall + 7 * DAY);
  const last = next.getUTCMonth() !== date.getUTCMonth();
  const nth = last ? -1 : Math.ceil(date.getUTCDate() / 7);
  const day = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][weekdayOf(wall)];
  return `BYMONTH=${date.getUTCMonth() + 1};BYDAY=${nth}${day}`;
}

/** The definition of a zone for programs that do not know it by its name. */
export function writeZone(zone: string, from: number, now: number): readonly string[] {
  const year = (moment: number): number => new Date(moment).getUTCFullYear();
  const begin = Date.UTC(Math.max(1970, year(from) - 1), 0, 1);
  const end = Date.UTC(Math.max(year(from), year(now)) + 2, 0, 1);
  const all = turns(zone, begin, end);
  const part = ({ at, from: old, to }: Turn, summer: boolean, rule?: string): readonly string[] => {
    const name = summer ? 'DAYLIGHT' : 'STANDARD';
    return [
      `BEGIN:${name}`,
      `DTSTART:${writeStamp(writeWall(at + old))}`,
      `TZOFFSETFROM:${writeOffset(old)}`,
      `TZOFFSETTO:${writeOffset(to)}`,
      ...(rule === undefined ? [] : [`RRULE:FREQ=YEARLY;${rule}`]),
      `END:${name}`,
    ];
  };
  const first = offsetAt(begin, zone);
  const lines = [...part({ at: begin, from: first, to: first }, false)];
  const lastYear = year(end - DAY);
  for (const turn of all) {
    const own = year(wallAt(turn.at, zone));
    // The turns of the last year go on for good, where a year before had the same.
    const rule = own === lastYear ? placeOf(turn) : undefined;
    lines.push(...part(turn, turn.to > turn.from, rule));
  }
  return ['BEGIN:VTIMEZONE', `TZID:${zone}`, ...lines, 'END:VTIMEZONE'];
}
