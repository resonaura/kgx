/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { openTimers, type DesktopShell, type SearchPort, type StorePort } from '@kgx/desktop';
import { ALL, excerptOf, notesIn, searchNotes, titleOf, writePlain } from '@kgx/desktop/data';
import type { MockParts } from '@kgx/desktop/mocks';
import type { FilesSession, Secret } from '@kgx/desktop/programs';
import type { FsService } from '@kgx/yuzu-host';
import {
  createSearch,
  openHabits,
  openRates,
  ownProviders,
  walk,
  type FoundNote,
  type SearchHost,
} from '@kgx/yuzu-search';

export interface PageSearch {
  readonly fs: FsService;
  readonly files: FilesSession;
  readonly copy: (text: string) => void;
  readonly openLink: (url: string) => void;
  /** Opens a file with the program that is for it. */
  readonly openFile: (path: string) => Promise<unknown>;
  readonly habits: StorePort;
  readonly timers: StorePort;
  readonly rates: StorePort;
  readonly secret: Secret;
  /** Left out where the page is not drawn on one canvas. */
  readonly screenshot?: () => Promise<void>;
}

/** Everything of the page: its notes, its events and the disk that is kept in the browser. */
export const pageSearch =
  ({ fs, files, copy, openLink, openFile, habits, timers, rates, secret, ...own }: PageSearch) =>
  (shell: DesktopShell, { notes, calendar, guests, system }: MockParts): SearchPort => {
    const ratesOf = openRates({ store: rates });
    const host: SearchHost = {
      ...own,
      copy,
      openLink,
      open: (app, what) => shell.openWith(app, what),
      appOf: (program) => program,
      notes: (query, most) => {
        const library = notes.store.state();
        const all = notesIn(library, ALL, Date.now());
        const found = searchNotes(all, query, library).slice(0, most);
        return Promise.resolve(
          found.map((note): FoundNote => ({
            id: note.id,
            title: titleOf(note),
            excerpt: excerptOf(note, library),
            edited: note.edited,
            locked: note.sealed !== undefined,
          })),
        );
      },
      noteText: (id) => {
        const note = notes.note(id);
        if (!note || note.sealed) return Promise.resolve(null);
        const { files: kept } = notes.store.state();
        return Promise.resolve(writePlain(note.blocks, (file) => kept[file]?.name ?? ''));
      },
      events: () => Promise.resolve(calendar.store.state().events),
      reminders: () => Promise.resolve(guests.reminders.library.reminders),
      files: {
        search: (query, most, signal) => walk(fs, fs.places.home, query, most, signal),
        open: async (path) => {
          const entry = await fs.stat(path);
          if (entry?.kind === 'folder') {
            files.visit(path);
            shell.open('files');
          } else await openFile(path);
        },
        reveal: (path) => {
          files.visit(path.slice(0, path.lastIndexOf('/')) || '/', [path]);
          shell.open('files');
        },
        trash: async (path) => void (await fs.trash(path)),
        preview: async ({ path, kind, size = 0 }) =>
          kind === 'file' && size < 262_144 ? { text: await fs.readText(path) } : {},
      },
      get rates() {
        return shell.state().wishes.search.rates ? ratesOf : undefined;
      },
      assistant: () => {
        const { address, model, notesTo } = shell.state().wishes.search;
        if (address === '') return undefined;
        return { address, model, key: secret.get, notes: notesTo === address };
      },
      emptyTrash: () => fs.emptyTrash(),
      timers: openTimers(timers, ({ title }) => {
        void system.notify({ appId: 'clock', title, body: 'The time is up.' });
      }),
    };
    const providers = ownProviders(shell, host);
    return createSearch({
      providers: () => providers,
      habits: openHabits(habits, Date.now),
      report: (message) => console.warn(message),
    });
  };
