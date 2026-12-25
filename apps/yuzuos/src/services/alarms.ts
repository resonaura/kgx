/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { stat } from 'node:fs/promises';
import { watchAlarms, type CalendarEvent, type Ring } from '@kgx/desktop/data';
import { connectCalendar, type CalendarLine } from '@kgx/yuzu-data/client';
import { orNothing } from '@kgx/yuzu-registry/node';

export interface AlarmsServiceOptions {
  /** The database of the calendar, which may not be there yet. */
  readonly file: string;
  readonly ring: (ring: Ring) => void;
  readonly report: (message: string) => void;
  readonly everyMs?: number;
  readonly now?: () => number;
  readonly connect?: (file: string) => Promise<Pick<CalendarLine, 'load' | 'close'>>;
}

const connectReader = (file: string): Promise<CalendarLine> =>
  connectCalendar({ file, readOnly: true });

/** Rings for the events of the calendar, whether its program runs or not. */
export function openAlarms({
  file,
  ring,
  report,
  connect = connectReader,
  ...times
}: AlarmsServiceOptions): () => void {
  let known: { readonly mark: string; readonly events: readonly CalendarEvent[] } | undefined;
  let said = '';
  const markOf = async (path: string): Promise<string> => {
    const found = await orNothing(stat(path));
    return found ? `${found.ino}:${found.size}:${found.mtimeMs}` : '';
  };
  const read = async (): Promise<readonly CalendarEvent[]> => {
    const main = await markOf(file);
    if (main === '') return [];
    // What was written last is in the file beside, until it is taken over.
    const mark = `${main} ${await markOf(`${file}-wal`)}`;
    if (known?.mark === mark) return known.events;
    const line = await connect(file);
    try {
      const events = (await line.load())?.events ?? [];
      known = { mark, events };
      said = '';
      return events;
    } finally {
      await line.close();
    }
  };
  return watchAlarms({
    ...times,
    events: read,
    ring,
    onError: (error) => {
      const text = `The alarms of the calendar wait: ${String(error)}`;
      if (text !== said) report(text);
      said = text;
    },
  });
}
