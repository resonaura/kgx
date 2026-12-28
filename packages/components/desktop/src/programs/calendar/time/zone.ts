/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// Times on the wall are counted as if the wall hung in Greenwich: milliseconds since 1970. With a
// zone they become moments, and only there does the time of summer matter.

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const WALL = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d)(?::(\d\d))?)?$/;

/** The wall time of `2026-12-24` or `2026-12-24T10:00`; null for anything else. */
export function readWall(text: string): number | null {
  const found = WALL.exec(text);
  if (!found) return null;
  const [year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0] = found
    .slice(1)
    .map((part) => Number(part ?? 0));
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  // The 31st of February is no day.
  return new Date(wall).toISOString().startsWith(text.slice(0, 10)) && hour < 24 ? wall : null;
}

export const writeDay = (wall: number): string => new Date(wall).toISOString().slice(0, 10);
export const writeWall = (wall: number): string => new Date(wall).toISOString().slice(0, 19);
export const dayOf = (wall: number): number => Math.floor(wall / DAY) * DAY;
/** From Sunday, which is 0. */
export const weekdayOf = (wall: number): number => new Date(wall).getUTCDay();

import { zoneOffset, validZone } from '../../../locale/zones.js';
export const isZone = (zone: string): boolean => validZone(zone);
let cachedOwnZone = '';
let cachedOwnZoneAt = 0;

export const ownZone = (): string => {
  const now = Date.now();
  if (!cachedOwnZone || now - cachedOwnZoneAt > 60_000) {
    cachedOwnZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    cachedOwnZoneAt = now;
  }
  return cachedOwnZone;
};

export function wallAt(moment: number, zone: string): number {
  return moment + zoneOffset(moment, zone);
}
export const offsetAt = (moment: number, zone: string): number => zoneOffset(moment, zone);

/**
 * The moment when a wall in this zone shows the time. One that comes twice is the first of the two,
 * and one that is left out in spring is as much later as the clocks go forward.
 */
export function momentOf(wall: number, zone: string): number {
  if (zone === 'UTC') return wall;
  const before = offsetAt(wall - DAY, zone);
  const after = offsetAt(wall + DAY, zone);
  const found = [before, after]
    .map((offset) => wall - offset)
    .filter((moment) => wallAt(moment, zone) === wall);
  return found.length > 0 ? Math.min(...found) : wall - before;
}
