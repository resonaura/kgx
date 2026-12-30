/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// What the programs keep, without anything that draws: for the processes that save and search it.

export { isMessage, say } from '../locale/messages.js';
export { phraseWords } from '../locale/phrase.js';
export type { TimeLocale } from '../locale/state.js';
export type { NewEvent } from './calendar/follow.js';
export { linkTo, readLink, splitLinks, type LinkKind, type ProgramLink } from './links.js';
export { lost, type Kept, type Repository } from './keep/kept.js';
export { watchAlarms, type AlarmsOptions, type Ring } from './calendar/library/alarms.js';
export { addEvent, type Draft } from './calendar/library/change.js';
export { allOccurrences, occurrences, type Occurrence } from './calendar/library/occur.js';
export {
  DAY,
  dayOf,
  HOUR,
  isZone,
  MINUTE,
  momentOf,
  ownZone,
  wallAt,
  weekdayOf,
  writeDay,
  writeWall,
} from './calendar/time/zone.js';
export { lengthIn, whenIn, type When } from './calendar/time/when.js';
export { plainEvent, readCalendar, readEvent } from './calendar/library/read.js';
export { firstCalendar } from './calendar/library/samples.js';
export { openKeptCalendar, type CalendarStore } from './calendar/library/store.js';
export {
  CLEAN_CALENDAR,
  EMPTY_CALENDAR,
  type CalendarChange,
  type CalendarEvent,
  type CalendarLibrary,
  type CalendarList,
  type CalendarRepository,
} from './calendar/library/types.js';
export { openKeptNotes, type KeptNotesOptions } from './notes/library/kept.js';
export { readBlocks, readLibrary } from './notes/library/read.js';
export type { NotesStore } from './notes/library/store.js';
export {
  ALL,
  EMPTY,
  PREFERENCES,
  type Attachment,
  type Folder,
  type Library,
  type Note,
  type NotesChange,
  type NotesRepository,
  type Preferences,
  type Rule,
} from './notes/library/types.js';
export { excerptOf, notesIn, search as searchNotes, titleOf } from './notes/library/view.js';
export type { Guests } from './calendar/guests.js';
export { guestReminders } from './reminders/library/agenda.js';
export { plainReminder, readReminder, readReminders } from './reminders/library/read.js';
export { watchReminders, type ReminderRingOptions } from './reminders/library/ring.js';
export { firstReminders } from './reminders/library/samples.js';
export { openKeptReminders, type RemindersStore } from './reminders/library/store.js';
export { readLine as readReminderLine } from './reminders/library/phrase.js';
export { isDay, wallOf as dueOf } from './reminders/library/due.js';
export {
  EMPTY_REMINDERS,
  type Reminder,
  type ReminderList,
  type RemindersChange,
  type RemindersLibrary,
  type RemindersRepository,
} from './reminders/library/types.js';
export { plainRecording, readVoice } from './voice/library/read.js';
export { firstSound, firstVoice } from './voice/library/samples.js';
export { openKeptVoice, type VoiceStore } from './voice/library/store.js';
export {
  EMPTY_VOICE,
  type Recording,
  type VoiceChange,
  type VoiceLibrary,
  type VoiceRepository,
  type Word,
} from './voice/library/types.js';
export { readAccounts, readBody, readMail } from './mail/library/read.js';
export { firstMail, sampleBody } from './mail/samples/index.js';
export { openKeptMail, type MailStore } from './mail/library/store.js';
export {
  EMPTY_MAIL,
  type Message as MailMessage,
  type Body as MailBody,
  type MailChange,
  type MailLibrary,
  type MailRepository,
} from './mail/library/types.js';
export { bytesToDataUrl } from './media/types.js';
export { dataBytes, dataText } from './notes/host.js';
export { writeMarkdown, writePlain } from './notes/text/markdown.js';
export { newId, tableBlock, textBlock } from './notes/text/types.js';
export type { Block, Marks, Run } from './notes/text/types.js';
