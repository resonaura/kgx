/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Value } from '../core/value.js';
import { followCalendar, type CalendarSession } from '../programs/calendar/index.js';
import type { ClockSession } from '../programs/clock/index.js';
import type { EditorSession } from '../programs/editor/index.js';
import { splitLinks } from '../programs/links.js';
import { followNotes, type NotesSession } from '../programs/notes/index.js';
import type { ViewerSession } from '../programs/viewer/index.js';
import type { PageMonitor } from './monitor.js';

interface Opened {
  readonly texts: EditorSession;
  readonly pictures: ViewerSession;
  readonly notes: NotesSession;
  readonly calendar: CalendarSession;
  readonly clock: ClockSession;
  readonly machine: PageMonitor;
  /** The page of the settings. */
  readonly page: Value<string>;
}

/** Gives a program the files and links that it was opened with. */
export function openIn(parts: Opened, app: string, what: readonly string[]): void {
  const { texts, pictures, notes, calendar, clock, machine, page } = parts;
  const { links, files: paths } = splitLinks(what);
  if (app === 'editor') for (const path of paths) void texts.openPath(path);
  if (app === 'viewer') void pictures.openFiles(paths);
  if (app === 'notes') followNotes(notes, links);
  if (app === 'calendar') followCalendar(calendar, links);
  if (app === 'monitor') machine.session.follow(what);
  if (app === 'clock') {
    const hit = what.find((u) => u.startsWith('yuzu://clock/'));
    const tab = hit?.slice('yuzu://clock/'.length);
    if (tab === 'world' || tab === 'alarms' || tab === 'stopwatch' || tab === 'timers')
      clock.setTab(tab);
  }
  const asked = links.findLast(({ kind }) => kind === 'page');
  if (app === 'settings' && asked) page.set(() => asked.name);
}
