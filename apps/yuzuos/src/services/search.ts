/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  openTimers,
  type DesktopShell,
  type SearchPort,
  type StorePort,
  type Timer,
} from '@kgx/desktop';
import { linkTo } from '@kgx/desktop/data';
import type { Secret } from '@kgx/desktop/programs';
import { connectNotes, type NotesLine } from '@kgx/yuzu-data/client';
import type { Opening } from '@kgx/yuzu-files';
import type { FsService } from '@kgx/yuzu-host';
import {
  createSearch,
  openHabits,
  openRates,
  ownProviders,
  type SearchHost,
  type SearchProvider,
} from '@kgx/yuzu-search';
import { connectIndex, type IndexLine } from '@kgx/yuzu-search/node';
import { otherLayouts } from '@kgx/shell/match';
import { FILES } from '../programs/names.js';
import { markOf, openEvents } from './kept/events.js';
import { openRemindersReader } from './kept/reminders.js';

export interface SearchServiceOptions {
  readonly fs: FsService;
  readonly opening: Opening;
  readonly open: (app: string, what: readonly string[]) => void;
  readonly appOf: (program: string) => string;
  readonly pathOf: (app: string) => string | undefined;
  readonly copy: (text: string) => void;
  readonly openLink: (url: string) => void;
  readonly ring: (timer: Timer) => void;
  readonly secret: Secret;
  readonly files: {
    readonly notes: string;
    readonly calendar: string;
    readonly reminders: string;
    readonly index: string;
  };
  readonly stores: {
    readonly habits: StorePort;
    readonly timers: StorePort;
    readonly rates: StorePort;
  };
  /** Those of programs from elsewhere. */
  readonly more?: readonly SearchProvider[];
  readonly report: (message: string) => void;
  /** Files are looked through again when a search begins so long after the last time. */
  readonly freshMs?: number;
}

const FRESH_MS = 60_000;
const LARGEST_TEXT = 262_144;

/** The notes for a program that only looks. The file may come later, or be made anew. */
function openNotesReader(file: string) {
  let opened: { readonly mark: string; readonly line: Promise<NotesLine> } | undefined;
  const close = (): void => {
    void opened?.line.then((line) => line.close()).catch(() => undefined);
    opened = undefined;
  };
  return {
    line: async (): Promise<NotesLine | null> => {
      const mark = (await markOf(file)).split(':')[0] ?? '';
      if (mark === '') return null;
      if (opened?.mark !== mark) {
        close();
        opened = { mark, line: connectNotes({ file, readOnly: true }) };
      }
      try {
        return await opened.line;
      } catch (error) {
        // The next search tries again.
        opened = undefined;
        throw error;
      }
    },
    close,
  };
}

/** The index of files, made anew when other folders are left out. */
function openLookup({
  fs,
  file,
  without,
  freshMs,
  report,
}: {
  readonly fs: FsService;
  readonly file: string;
  readonly without: () => readonly string[];
  readonly freshMs: number;
  readonly report: (message: string) => void;
}) {
  let made: { readonly key: string; readonly line: Promise<IndexLine>; at: number } | undefined;
  const { home, ...others } = fs.places;
  // Folders of the person may lie on another disk.
  const outside = Object.values(others).filter(
    (path) => typeof path === 'string' && !path.startsWith(`${home}/`),
  );
  const close = async (): Promise<void> => {
    const last = made;
    made = undefined;
    const line = await last?.line.catch(() => undefined);
    await line?.close();
  };
  /** Tells what is known already; what is new comes to the next search. */
  const line = async (): Promise<IndexLine> => {
    const key = without().join('\n');
    if (made?.key !== key) {
      await close();
      const options = { file, roots: [home, ...outside], without: without() };
      made ??= { key, line: connectIndex(options), at: -Infinity };
    }
    const mine = made;
    if (!mine) throw new Error('The index of files is closed.');
    const index = await mine.line;
    if (Date.now() - mine.at > freshMs) {
      mine.at = Date.now();
      index.refresh().catch((error: unknown) => {
        if (made === mine) report(`The files: ${String(error)}`);
      });
    }
    return index;
  };
  return { line, close };
}

/** The search over the data of this computer. */
export function openSearch(options: SearchServiceOptions): {
  readonly port: (shell: DesktopShell) => SearchPort;
  /** Looks through the files, so that the first search does not have to. */
  readonly begin: (shell: DesktopShell) => void;
  readonly stop: () => Promise<void>;
} {
  const { fs, opening, open, appOf, files, stores, secret, more = [], report } = options;
  const { copy, openLink, pathOf } = options;
  const notes = openNotesReader(files.notes);
  const reminders = openRemindersReader(files.reminders);
  let shell: DesktopShell | undefined;
  const wishes = () => shell?.state().wishes.search;
  const lookup = openLookup({
    fs,
    file: files.index,
    without: () => wishes()?.without ?? [],
    freshMs: options.freshMs ?? FRESH_MS,
    report,
  });
  const timers = openTimers(stores.timers, options.ring);
  const ratesOf = openRates({ store: stores.rates });
  const host: SearchHost = {
    copy,
    openLink,
    open,
    appOf,
    pathOf,
    notes: async (query, most) => (await notes.line())?.search(query, most) ?? [],
    noteText: async (id) => (await notes.line())?.text(id) ?? null,
    events: openEvents(files.calendar),
    reminders: async () => (await reminders())?.reminders ?? [],
    timers,
    files: {
      search: async (query, most) =>
        (await lookup.line()).search([query, ...otherLayouts(query)], most),
      open: async (path) => {
        const entry = await fs.stat(path);
        if (!entry) throw new Error('This file is not there any more.');
        if (entry.kind === 'folder') return open(FILES, [path]);
        const [app] = await opening.appsFor(await opening.typeOf(path));
        if (!app) throw new Error(`No program opens “${entry.name}”.`);
        return opening.open(app.id, [path]);
      },
      reveal: (path) => open(FILES, [linkTo('reveal', path)]),
      trash: async (path) => void (await fs.trash(path)),
      preview: async ({ path, kind, excerpt, size = 0 }) =>
        kind === 'file' && excerpt !== undefined && size <= LARGEST_TEXT
          ? { text: await fs.readText(path) }
          : {},
    },
    emptyTrash: () => fs.emptyTrash(),
    get rates() {
      return wishes()?.rates === true ? ratesOf : undefined;
    },
    assistant: () => {
      const { address = '', model = '', notesTo } = wishes() ?? {};
      if (address === '') return undefined;
      return { address, model, key: secret.get, notes: notesTo === address };
    },
  };
  return {
    port: (made) => {
      shell = made;
      const own = ownProviders(made, host);
      return createSearch({
        providers: () => [...own, ...more],
        habits: openHabits(stores.habits, Date.now),
        report: (message) => report(`Search: ${message}`),
      });
    },
    begin: (made) => {
      shell = made;
      lookup.line().catch((error: unknown) => report(`The files: ${String(error)}`));
    },
    stop: async () => {
      timers.stop();
      notes.close();
      await lookup.close();
    },
  };
}
