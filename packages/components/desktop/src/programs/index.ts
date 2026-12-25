/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { APP_ART } from './art.js';
export {
  CalendarApp,
  calendarMenus,
  CalendarSession,
  firstCalendar,
  followCalendar,
  openCalendar,
  type CalendarHost,
  type CalendarStore,
} from './calendar/index.js';
export { PROGRAMS, type Program } from './catalogue.js';
export { FilesApp } from './files.js';
export { filesMenus, FilesSession, type FilesWishes } from './explorer/index.js';
export type { ProgramWindow, Secret, SettingsHost } from './host.js';
export { LayeredIcons } from './icons.js';
export {
  dataBytes,
  firstNotes,
  followNotes,
  NotesApp,
  notesMenus,
  NotesSession,
  openNotes,
  textData,
  type NotesHost,
  type OpenedFile,
} from './notes/index.js';
export { linkTo, readLink, splitLinks, type ProgramLink } from './links.js';
export { FIRST_PAGE, SettingsApp } from './settings.js';
export { Calculator, Clock, NO_SUM, Photos, type Sum } from './small.js';
export {
  TerminalApp,
  terminalMenus,
  TerminalSession,
  TerminalWindow,
  type Pty,
  type PtyEnd,
  type PtyOptions,
  type TerminalPort,
} from './terminal/index.js';
