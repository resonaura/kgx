/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// Data in a thread of its own. The database itself is not loaded into the process that asks.

export { connectCalendar, connectNotes, type CalendarLine, type NotesLine } from './line/client.js';
