/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DAY, dayOf, isZone, momentOf, wallAt } from '@kgx/desktop/data';
import { matchName, plainText } from '@kgx/shell';
import { whenIn } from './when.js';

/** Short names stand for the clock of a place, so the time of summer is counted for the day. */
const SHORT: Readonly<Record<string, string>> = {
  utc: 'UTC',
  gmt: 'UTC',
  bst: 'Europe/London',
  wet: 'Europe/Lisbon',
  cet: 'Europe/Berlin',
  cest: 'Europe/Berlin',
  eet: 'Europe/Kyiv',
  eest: 'Europe/Kyiv',
  msk: 'Europe/Moscow',
  ist: 'Asia/Kolkata',
  jst: 'Asia/Tokyo',
  kst: 'Asia/Seoul',
  aest: 'Australia/Sydney',
  aedt: 'Australia/Sydney',
  est: 'America/New_York',
  edt: 'America/New_York',
  et: 'America/New_York',
  cst: 'America/Chicago',
  cdt: 'America/Chicago',
  mst: 'America/Denver',
  mdt: 'America/Denver',
  pst: 'America/Los_Angeles',
  pdt: 'America/Los_Angeles',
  pt: 'America/Los_Angeles',
};
/** Places that give no zone its name. */
const PLACES: Readonly<Record<string, string>> = {
  'san francisco': 'America/Los_Angeles',
  seattle: 'America/Los_Angeles',
  boston: 'America/New_York',
  washington: 'America/New_York',
  miami: 'America/New_York',
  montreal: 'America/Toronto',
  ottawa: 'America/Toronto',
  beijing: 'Asia/Shanghai',
  delhi: 'Asia/Kolkata',
  mumbai: 'Asia/Kolkata',
  kyiv: 'Europe/Kyiv',
  киев: 'Europe/Kyiv',
  київ: 'Europe/Kyiv',
  odesa: 'Europe/Kyiv',
  lviv: 'Europe/Kyiv',
  львов: 'Europe/Kyiv',
  львів: 'Europe/Kyiv',
  munich: 'Europe/Berlin',
  hamburg: 'Europe/Berlin',
  barcelona: 'Europe/Madrid',
  milan: 'Europe/Rome',
  geneva: 'Europe/Zurich',
  krakow: 'Europe/Warsaw',
  токио: 'Asia/Tokyo',
  токіо: 'Asia/Tokyo',
  лондон: 'Europe/London',
  берлин: 'Europe/Berlin',
  берлін: 'Europe/Berlin',
  париж: 'Europe/Paris',
  варшава: 'Europe/Warsaw',
  'нью йорк': 'America/New_York',
  'нью-йорк': 'America/New_York',
};

let cities: ReadonlyMap<string, string> | undefined;
/** The cities that zones are named after. */
const citiesOf = (): ReadonlyMap<string, string> =>
  (cities ??= new Map([
    ...Intl.supportedValuesOf('timeZone').map((zone): [string, string] => [
      plainText(zone.slice(zone.lastIndexOf('/') + 1).replaceAll('_', ' ')),
      zone,
    ]),
    ...Object.entries(PLACES)
      .filter(([, zone]) => isZone(zone))
      .map(([name, zone]): [string, string] => [plainText(name), zone]),
  ]));

export interface Place {
  readonly name: string;
  readonly zone: string;
}

const capital = (text: string): string =>
  text.replaceAll(/(?<![\p{L}])\p{L}/gu, (letter) => letter.toLocaleUpperCase());

export function placeOf(text: string): Place | null {
  const sought = plainText(text);
  const short = SHORT[sought];
  if (short !== undefined) return { name: sought.toUpperCase(), zone: short };
  const exact = citiesOf().get(sought);
  if (exact !== undefined) return { name: capital(text.trim()), zone: exact };
  if (sought.length < 4) return null;
  let best: Place | null = null;
  let most = 0.45;
  for (const [name, zone] of citiesOf()) {
    const score = matchName(sought, name);
    if (score > most) [best, most] = [{ name: capital(name), zone }, score];
  }
  return best;
}

export interface TimeAnswer {
  /** A time on the wall of the place. */
  readonly wall: number;
  readonly place: Place;
  /** The day beside that of the person or of the first place: -1, 0 or 1. */
  readonly days: number;
  readonly from: string;
}

const IN =
  /^(?:what(?:'s| is) the )?(?:time|время|час|который час|котра година)\s+(?:in|at|в|у)\s+(.+)$/iu;
const BETWEEN = /^(.*?\d.*?)\s+(\p{L}[\p{L} -]*?)\s+(?:to|in|в|у)\s+(\p{L}[\p{L} -]*)$/iu;

/** `time in Tokyo`, `18:00 CET to PST`. */
export function timeOf(text: string, now: number, zone: string): TimeAnswer | null {
  const own = wallAt(now, zone);
  const asked = IN.exec(text.trim());
  if (asked) {
    const place = placeOf(asked[1] ?? '');
    if (!place) return null;
    const wall = wallAt(now, place.zone);
    return { wall, place, days: (dayOf(wall) - dayOf(own)) / DAY, from: 'Now' };
  }
  const [, clock = '', first = '', second = ''] = BETWEEN.exec(text.trim()) ?? [];
  const [from, to] = [placeOf(first), placeOf(second)];
  if (!from || !to) return null;
  const there = dayOf(wallAt(now, from.zone));
  const when = whenIn(clock, there);
  if (!when || when.allDay || when.rest !== '') return null;
  const wall = wallAt(momentOf(when.start, from.zone), to.zone);
  return {
    wall,
    place: to,
    days: (dayOf(wall) - dayOf(when.start)) / DAY,
    from: `${clock.trim()} ${from.name}`,
  };
}
