/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CalendarEvent, CalendarLibrary } from '@kgx/desktop/data';
import { connectCalendar } from '@kgx/yuzu-data/client';
import { openReader, type Reader } from './watched.js';

export { markOf } from './watched.js';

export type ConnectEvents = (file: string) => Promise<Reader<CalendarLibrary>>;

const connectReader: ConnectEvents = (file) => connectCalendar({ file, readOnly: true });

/** Reads the events of the calendar, which its program writes. */
export function openEvents(
  file: string,
  connect: ConnectEvents = connectReader,
): () => Promise<readonly CalendarEvent[]> {
  const read = openReader(file, connect);
  return async () => (await read())?.events ?? [];
}
