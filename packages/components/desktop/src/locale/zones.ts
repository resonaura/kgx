/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import moment from 'moment-timezone';

// Some browsers still ship pre-2026 ICU. Use the bundled IANA data for offsets,
// including aliases, keeping Intl for locale-specific calendars and typography.
export const tzVersion = moment.tz.dataVersion;
export const zones = moment.tz.names().filter((id) => id.includes('/') || id === 'UTC');
const identifiers = new Set(moment.tz.names());
export const validZone = (id: unknown): id is string =>
  typeof id === 'string' && id.length <= 80 && identifiers.has(id);
export function localZone() {
  const id = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return validZone(id) ? id : 'UTC';
}
export function zoneOffset(ms: number, id: string) {
  const zone = moment.tz.zone(id === 'local' ? localZone() : id);
  if (!zone) throw new RangeError('Invalid IANA time zone');
  return -zone.utcOffset(ms) * 60000;
}
export const wallDate = (date: Date, id: string) =>
  new Date(date.getTime() + zoneOffset(date.getTime(), id));
