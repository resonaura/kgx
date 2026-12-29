/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { keepIn, keepText, listChange, type Kept } from '../../keep/kept.js';
import { readRemindersText, writeReminders } from './read.js';
import {
  EMPTY_REMINDERS,
  type RemindersChange,
  type RemindersLibrary,
  type RemindersRepository,
} from './types.js';

export type RemindersStore = Kept<RemindersLibrary>;

/** The reminders over a place that keeps a text. */
export const openReminders = (
  port: StorePort,
  first: () => RemindersLibrary = () => EMPTY_REMINDERS,
): RemindersStore =>
  keepText(port, {
    read: readRemindersText,
    write: writeReminders,
    first,
    empty: EMPTY_REMINDERS,
    unread:
      'The saved reminders cannot be read. They are left alone, and new reminders are not kept.',
  });

function between(before: RemindersLibrary, after: RemindersLibrary): RemindersChange | null {
  if (before === after) return null;
  const reminders = listChange(before.reminders, after.reminders);
  const change: RemindersChange = {
    ...(before.groups === after.groups ? {} : { groups: after.groups }),
    ...(before.lists === after.lists ? {} : { lists: after.lists }),
    ...(reminders.put.length > 0 ? { reminders: reminders.put } : {}),
    ...(reminders.gone.length > 0 ? { goneReminders: reminders.gone } : {}),
    ...(before.preferences === after.preferences ? {} : { preferences: after.preferences }),
  };
  return Object.keys(change).length > 0 ? change : null;
}

const NOTHING: RemindersLibrary = {
  groups: [],
  lists: [],
  reminders: [],
  preferences: { ...EMPTY_REMINDERS.preferences },
};

/** The reminders over a repository. */
export const openKeptReminders = (
  repository: RemindersRepository,
  first: () => RemindersLibrary = () => EMPTY_REMINDERS,
): Promise<RemindersStore> => keepIn(repository, { between, nothing: NOTHING, first });
