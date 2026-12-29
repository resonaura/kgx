/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { openCalendarData, type CalendarData, type CalendarDataOptions } from './calendar/data.js';
export * from './client.js';
export { openMailData, type MailData, type MailDataOptions } from './mail/data.js';
export { openNotesData, type NotesHit, type NotesDataOptions } from './notes/data.js';
export { fromDocument, toDocument } from './notes/form.js';
export {
  openRemindersData,
  type RemindersData,
  type RemindersDataOptions,
} from './reminders/data.js';
export { openDatabase, type Database, type DatabaseOptions } from './sqlite/database.js';
export { openVoiceData, type VoiceData, type VoiceDataOptions } from './voice/data.js';
