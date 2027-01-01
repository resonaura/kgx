/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// The thread of a program that waits for the disk in the place of its window.

import { workerData } from 'node:worker_threads';
import { openCalendarData } from './calendar/data.js';
import { openMailData } from './mail/data.js';
import { openNotesData } from './notes/data.js';
import { openRemindersData } from './reminders/data.js';
import { serve } from './line/serve.js';
import { fields } from './line/words.js';
import { openVoiceData } from './voice/data.js';

const { kind, file, before, readOnly } = fields(workerData);
if (typeof file !== 'string') throw new Error('There is no such data.');
const place = { file, readOnly: readOnly === true };
// What comes over the line has the types of the client, which is of the same version.
if (kind === 'calendar') {
  const { load, save, search, close, readOnly: reason } = openCalendarData(place);
  serve({ load, save, search, close }, reason);
} else if (kind === 'reminders') {
  const { load, save, search, close, readOnly: reason } = openRemindersData(place);
  serve({ load, save, search, close }, reason);
} else if (kind === 'voice') {
  const { load, save, close, readOnly: reason } = openVoiceData(place);
  serve({ load, save, close }, reason);
} else if (kind === 'mail') {
  const { readOnly: reason, ...data } = openMailData(place);
  serve(data, reason);
} else if (kind === 'notes') {
  const data = openNotesData({ ...place, ...(typeof before === 'string' ? { before } : {}) });
  const { load, index, save, search, text, close, readOnly: reason } = data;
  serve({ load, index, save, search, text, close }, reason);
} else throw new Error('There is no such data.');
