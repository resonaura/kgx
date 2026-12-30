/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { fields } from '../bus.js';

const some = (list: unknown, on: string): boolean =>
  Array.isArray(list) && list.some((one) => fields(one)[on] === true);

/** Something is to ring: an alarm that is on, or a timer that runs. */
export const armed = ({
  alarms,
  timers,
}: {
  readonly alarms: unknown;
  readonly timers: unknown;
}): boolean => some(alarms, 'enabled') || some(timers, 'running');

/** Whether the clock has to run after a start of the computer, although nobody has opened it. */
export async function clockWaits(file: string): Promise<boolean> {
  try {
    const { alarms, timers } = fields(JSON.parse(await readFile(file, 'utf8')));
    return armed({ alarms, timers });
  } catch (error) {
    // Nothing was ever set.
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
}
