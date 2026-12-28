/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { watchAlarms, type AlarmsOptions, type Ring } from '@kgx/desktop/data';
import { openEvents, type ConnectEvents } from './events.js';

export interface AlarmsServiceOptions {
  /** The database of the calendar, which may not be there yet. */
  readonly file: string;
  readonly ring: (ring: Ring) => void;
  readonly report: (message: string) => void;
  readonly system?: AlarmsOptions['system'];
  readonly everyMs?: number;
  readonly now?: () => number;
  readonly connect?: ConnectEvents;
}

/** Rings for the events of the calendar, whether its program runs or not. */
export function openAlarms({
  file,
  ring,
  report,
  connect,
  ...times
}: AlarmsServiceOptions): () => void {
  const read = openEvents(file, connect);
  let said = '';
  return watchAlarms({
    ...times,
    events: async () => {
      const events = await read();
      said = '';
      return events;
    },
    ring,
    onError: (error) => {
      const text = `The alarms of the calendar wait: ${String(error)}`;
      if (text !== said) report(text);
      said = text;
    },
  });
}
