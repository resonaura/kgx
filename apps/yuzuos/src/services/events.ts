/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { stat } from 'node:fs/promises';
import type { CalendarEvent } from '@kgx/desktop/data';
import { connectCalendar, type CalendarLine } from '@kgx/yuzu-data/client';
import { orNothing } from '@kgx/yuzu-registry/node';

export type ConnectEvents = (file: string) => Promise<Pick<CalendarLine, 'load' | 'close'>>;

const connectReader: ConnectEvents = (file) => connectCalendar({ file, readOnly: true });

/** What tells one state of a file from another; empty where there is none. */
export async function markOf(path: string): Promise<string> {
  const found = await orNothing(stat(path));
  return found ? `${found.ino}:${found.size}:${found.mtimeMs}` : '';
}

/** Reads the events of the calendar, which its program writes, and only when they changed. */
export function openEvents(
  file: string,
  connect: ConnectEvents = connectReader,
): () => Promise<readonly CalendarEvent[]> {
  let known: { readonly mark: string; readonly events: readonly CalendarEvent[] } | undefined;
  return async () => {
    const main = await markOf(file);
    if (main === '') return [];
    // What was written last is in the file beside, until it is taken over.
    const mark = `${main} ${await markOf(`${file}-wal`)}`;
    if (known?.mark === mark) return known.events;
    const line = await connect(file);
    try {
      const events = (await line.load())?.events ?? [];
      known = { mark, events };
      return events;
    } finally {
      await line.close();
    }
  };
}
