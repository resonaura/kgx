/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type OwnNotice } from '@kgx/desktop';
import {
  EMPTY_REMINDERS,
  guestReminders,
  linkTo,
  say,
  watchReminders,
  type Guests,
  type LinkKind,
  type ReminderRingOptions,
  type RemindersLibrary,
} from '@kgx/desktop/data';
import { connectReminders } from '@kgx/yuzu-data/client';
import { openReader, type Reader } from './watched.js';

export type ConnectReminders = (file: string) => Promise<Reader<RemindersLibrary>>;

const connectReader: ConnectReminders = (file) => connectReminders({ file, readOnly: true });

/** Reads the reminders, which their program writes. */
export const openRemindersReader = (
  file: string,
  connect: ConnectReminders = connectReader,
): (() => Promise<RemindersLibrary | null>) => openReader(file, connect);

export interface ReminderRingsOptions {
  /** The database of the reminders, which may not be there yet. */
  readonly file: string;
  readonly appId: string;
  readonly tell: (notice: OwnNotice) => void;
  readonly open: (app: string, what: readonly string[]) => void;
  readonly report: (message: string) => void;
  readonly system: NonNullable<ReminderRingOptions['system']>;
  readonly everyMs?: number;
  readonly now?: () => number;
  readonly connect?: ConnectReminders;
}

const ACTIONS: Readonly<Record<string, LinkKind>> = {
  complete: 'finish-reminder',
  later: 'later-reminder',
};

/** Tells of reminders in time, whether their program runs or not. It does what is chosen then. */
export function openReminderRings({
  file,
  appId,
  tell,
  open,
  report,
  system,
  connect,
  ...times
}: ReminderRingsOptions): () => void {
  const read = openRemindersReader(file, connect);
  let said = '';
  return watchReminders({
    ...times,
    system,
    library: async () => {
      const library = await read();
      said = '';
      return library ?? EMPTY_REMINDERS;
    },
    ring: ({ name, title, body }) => {
      const words = system().preferredLanguages;
      tell({
        appId,
        appName: say(words, 'Reminders'),
        title,
        body,
        actions: [
          { id: 'complete', label: say(words, 'Complete') },
          { id: 'later', label: say(words, 'Remind Me in 1 Hour') },
        ],
        open: (action = '') => open(appId, [linkTo(ACTIONS[action] ?? 'reminder', name)]),
      });
    },
    onError: (error) => {
      const text = `The reminders wait: ${String(error)}`;
      if (text !== said) report(text);
      said = text;
    },
  });
}

export interface ReminderGuestsOptions {
  readonly file: string;
  /** Has the program of the reminders do something with one of them. */
  readonly ask: (kind: LinkKind, name: string) => void;
  readonly report: (error: unknown) => void;
  readonly everyMs?: number;
  readonly connect?: ConnectReminders;
}

/** The reminders with a day, for the calendar. Their own program does what is done with them. */
export function guestsOfReminders({
  file,
  ask,
  report,
  everyMs = 3000,
  connect,
}: ReminderGuestsOptions): { readonly guests: Guests; readonly stop: () => void } {
  const read = openRemindersReader(file, connect);
  const library = createValue<RemindersLibrary | null>(null);
  let said = '';
  const look = async (): Promise<void> => {
    try {
      const next = await read();
      if (next !== library.state()) library.set(() => next);
      said = '';
    } catch (error) {
      if (String(error) !== said) report(error);
      said = String(error);
    }
  };
  void look();
  const timer = setInterval(() => void look(), everyMs);
  return {
    guests: {
      subscribe: library.subscribe,
      events: () => {
        const known = library.state();
        return known === null ? [] : guestReminders(known);
      },
      open: (id) => ask('reminder', id),
      move: (id, start, allDay) =>
        ask('move-reminder', `${id}\n${start}\n${allDay ? 'day' : 'time'}`),
    },
    stop: () => clearInterval(timer),
  };
}
