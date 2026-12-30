/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { OwnNotice } from '@kgx/desktop';
import type { Ring, TimeLocale } from '@kgx/desktop/data';
import { calendarFile, clockFile, remindersFile } from '../../apps/folders.js';
import { appIdOf } from '../../programs/names.js';
import { openAlarms } from './alarms.js';
import { clockWaits } from './clock.js';
import { openReminderRings } from './reminders.js';

export interface RingsOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly tell: (notice: OwnNotice) => void;
  readonly open: (app: string, what: readonly string[]) => void;
  /** Starts a program without a window. */
  readonly wait: (app: string) => void;
  readonly report: (message: string) => void;
  readonly system: () => TimeLocale;
}

/** Tells of events and reminders in time, whether their programs run or not. */
export function openRings({ env, tell, open, wait, report, system }: RingsOptions): () => void {
  const calendar = appIdOf('calendar');
  const ring = ({ title, body }: Ring): void =>
    tell({ appId: calendar, appName: 'Calendar', title, body, open: () => open(calendar, []) });
  clockWaits(clockFile(env)).then(
    (waits) => (waits ? wait(appIdOf('clock')) : undefined),
    (error: unknown) => report(`Clock: ${String(error)}`),
  );
  const stops = [
    openAlarms({ file: calendarFile(env), ring, report, system }),
    openReminderRings({
      file: remindersFile(env),
      appId: appIdOf('reminders'),
      tell,
      open,
      report,
      system,
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
