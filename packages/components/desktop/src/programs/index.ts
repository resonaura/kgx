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
export {
  EditorApp,
  editorMenus,
  EditorSession,
  type DiskEntry,
  type EditorDisk,
  type EditorHost,
  type OpenedDocumentFile,
} from './editor/index.js';
export { FilesApp } from './files.js';
export { filesMenus, FilesSession, type FilesWishes } from './explorer/index.js';
export type { ProgramWindow, Secret, SettingsHost } from './host.js';
export { LayeredIcons } from './icons.js';
export { SAMPLE_MEDIA_SPECS, sampleMediaBytes } from './media/samples.js';
export {
  mediaKindOf,
  mimeOf,
  type ImportedFile,
  type MediaBridge,
  type MediaEntry,
} from './media/types.js';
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
export {
  CalculatorApp,
  calculatorMenus,
  CalculatorSession,
  openCalculator,
  type CalculatorHost,
  type CalculatorRates,
} from './calculator/index.js';
export { Clock, Photos } from './small.js';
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
export { ViewerApp, viewerMenus, ViewerSession } from './viewer/index.js';
export { openWeather, WeatherApp, weatherMenus, WeatherSession } from './weather/index.js';
