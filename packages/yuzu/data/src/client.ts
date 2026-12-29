/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// Data in a thread of its own. The database itself is not loaded into the process that asks.

export {
  connect,
  connectCalendar,
  connectMail,
  connectNotes,
  connectReminders,
  connectVoice,
  type CalendarLine,
  type Line,
  type MailLine,
  type NotesLine,
  type RemindersLine,
} from './line/client.js';
