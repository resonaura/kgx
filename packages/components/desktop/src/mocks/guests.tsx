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
import type { ProgramLink } from '../programs/links.js';
import type { SettingsPage } from '../programs/settings.js';
import type { RemindersSession } from '../programs/reminders/index.js';
import type { TerminalPort } from '../programs/terminal/index.js';
import type { VfsBytes } from './dialogs.js';
import { diskGuest } from './guests/disk.js';
import { mailGuest } from './guests/mail.js';
import { remindersGuest } from './guests/reminders.js';
import { shortcutsGuest } from './guests/shortcuts.js';
import { stickiesGuest } from './guests/stickies.js';
import { stocksGuest } from './guests/stocks.js';
import { voiceGuest } from './guests/voice.js';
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

export class Guests {
  private readonly all: readonly Guest[];
  readonly reminders: RemindersSession;
  /** Pages that programs bring to the settings. */
  readonly pages: readonly SettingsPage[];
  readonly widgets: readonly WidgetProvider[];
  readonly shortcuts: ShortcutsPort;

  constructor(home: GuestHome) {
    const { session, ...reminders } = remindersGuest(home);
    this.reminders = session;
    const { page, ...mail } = mailGuest(home);
    const { page: uses, ...disk } = diskGuest(home);
    this.pages = [page, uses];
    const { widget, ...stocks } = stocksGuest(home);
    this.widgets = [widget];
    const { port, ...shortcuts } = shortcutsGuest(home);
    this.shortcuts = port;
    this.all = [disk, mail, reminders, shortcuts, stickiesGuest(home), stocks, voiceGuest(home)];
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
