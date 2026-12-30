/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import type { BarMenu, ShellNotification } from '@kgx/shell';
import type { StorePort } from '../core/ports.js';
import type { DesktopShell } from '../core/shell.js';
import type { StoragePort } from '../core/storage.js';
import type { ShortcutsPort } from '../core/shortcuts.js';
import type { FileDialogsPort } from '../core/dialogs.js';
import type { TimeLocale } from '../locale/state.js';
import type { CalendarSession } from '../programs/calendar/index.js';
import type { NotesSession } from '../programs/notes/index.js';
import type { PrintDesk } from '../programs/print/index.js';
import type { ProgramLink } from '../programs/links.js';
import type { SettingsPage } from '../programs/settings.js';
import type { RemindersSession } from '../programs/reminders/index.js';
import type { TerminalPort } from '../programs/terminal/index.js';
import type { VfsBytes } from './dialogs.js';
import { diskGuest } from './guests/disk.js';
import { mailGuest } from './guests/mail.js';
import { colorsyncGuest } from './guests/colorsync.js';
import { consoleGuest } from './guests/console.js';
import { meterGuest } from './guests/meter.js';
import { printGuest } from './guests/print.js';
import { remindersGuest } from './guests/reminders.js';
import { pageScreen, sharedScreen } from './guests/screen.js';
import { mapsGuest } from './guests/maps.js';
import { magnifierGuest } from './guests/magnifier.js';
import { pageSpeech } from './guests/aloud.js';
import { shortcutsGuest } from './guests/shortcuts.js';
import { stickiesGuest } from './guests/stickies.js';
import { stocksGuest } from './guests/stocks.js';
import { sysinfoGuest } from './guests/sysinfo.js';
import { voiceGuest } from './guests/voice.js';
import { voiceoverGuest } from './guests/voiceover.js';
import type { VoiceOverPort } from '../voiceover/index.js';
import type { WidgetProvider } from '../widgets/sdk/types.js';
import type { MockSystem } from './system.js';
import type { Props } from './window.js';

/** What a program on the page is given to live. */
export interface GuestHome {
  /** A place of this name that keeps a text from one visit to the next. */
  readonly keep: (name: string) => StorePort;
  readonly dialogs: FileDialogsPort;
  readonly io: VfsBytes;
  readonly calendar: CalendarSession;
  readonly notes: NotesSession;
  readonly locale: () => TimeLocale;
  readonly shell: () => DesktopShell | null;
  /** Runs lines of the shell of the page. */
  readonly command?: TerminalPort['run'];
  /** Where programs bring what is to be printed. */
  readonly printing: PrintDesk;
  /** The disks of the page. */
  readonly storage?: StoragePort;
}

/** A program that brings all of itself: its window, its menus and what it does without a window. */
export interface Guest {
  readonly id: string;
  /** Opens its windows. Left out by a program with the one window that the catalogue tells of. */
  readonly launch?: () => void;
  readonly draw: (props: Props) => React.ReactNode;
  readonly menus: () => readonly BarMenu[];
  readonly open?: (links: readonly ProgramLink[], files: readonly string[]) => void;
  /** Goes on for as long as the desktop is there. */
  readonly start?: (system: MockSystem) => () => void;
  readonly act?: (note: ShellNotification, action: string) => void;
  /** Saves what waits, before the page goes. */
  readonly end: () => void;
}

/** Files are held over a place or let go there; tells whether a program takes them. */
export type FilesOver = (
  paths: readonly string[],
  at: { readonly x: number; readonly y: number } | null,
  dropped: boolean,
) => boolean;

export class Guests {
  private readonly all: readonly Guest[];
  readonly reminders: RemindersSession;
  /** Pages that programs bring to the settings. */
  readonly pages: readonly SettingsPage[];
  readonly widgets: readonly WidgetProvider[];
  readonly shortcuts: ShortcutsPort;
  readonly voiceover: VoiceOverPort;
  readonly printing: PrintDesk;
  /** Files that are pulled over the window of another program. */
  readonly over: FilesOver;

  constructor(home: GuestHome) {
    this.printing = home.printing;
    const { session, ...reminders } = remindersGuest(home);
    this.reminders = session;
    const { page, ...mail } = mailGuest(home);
    const { page: uses, ...disk } = diskGuest(home);
    const { logs, ...told } = consoleGuest(home);
    const { page: about, ...info } = sysinfoGuest(home, logs);
    this.pages = [page, uses, about];
    const { widget, ...stocks } = stocksGuest(home);
    this.widgets = [widget];
    const { port, ...shortcuts } = shortcutsGuest(home);
    this.shortcuts = port;
    const { over, ...print } = printGuest(home);
    this.over = over;
    const screen = sharedScreen(pageScreen());
    const speech = pageSpeech();
    const { port: reader, ...voiceover } = voiceoverGuest(home, speech);
    this.voiceover = reader;
    this.all = [
      colorsyncGuest(home),
      meterGuest(home, screen()),
      magnifierGuest(home, screen(), speech),
      told,
      disk,
      mail,
      mapsGuest(home),
      print,
      reminders,
      shortcuts,
      stickiesGuest(home),
      info,
      stocks,
      voiceGuest(home),
      voiceover,
    ];
  }

  of(id: string): Guest | undefined {
    return this.all.find((one) => one.id === id);
  }

  start(system: MockSystem): () => void {
    const stops = this.all.map(({ start }) => start?.(system));
    return () => {
      for (const stop of stops) stop?.();
    };
  }

  end(): void {
    for (const { end } of this.all) end();
  }
}
