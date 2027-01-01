/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { dirname, join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type {
  CalendarEvent,
  CalendarLibrary,
  CalendarRepository,
  MailBody,
  MailLibrary,
  MailRepository,
  NotesRepository,
  Reminder,
  RemindersLibrary,
  RemindersRepository,
  VoiceLibrary,
  VoiceRepository,
} from '@kgx/desktop/data';
import { withFiles, type NotesIndex } from '../notes/attachments.js';
import { Files } from '../sqlite/files.js';
import type { NotesHit } from '../notes/data.js';
import { fields, type Ask, type Place } from './words.js';

const OWN = new URL(import.meta.resolve('@kgx/yuzu-data/worker'));

export interface Line {
  readonly readOnly?: string;
  readonly ask: (method: string, ...args: readonly unknown[]) => Promise<unknown>;
  readonly close: () => Promise<void>;
}

/** Opens data in a thread of its own, and fails with its reason where it cannot be opened. */
export async function connect(job: object, script: URL): Promise<Line> {
  const worker = new Worker(script, { workerData: job });
  const waiting = new Map<
    number,
    { readonly done: (value: unknown) => void; readonly fail: (error: Error) => void }
  >();
  let ended: Error | undefined;
  /** The thread keeps the program running only while an answer is due. */
  const settle = (): void => {
    if (waiting.size === 0) worker.unref();
  };
  const end = (error: Error): void => {
    ended ??= error;
    for (const { fail } of waiting.values()) fail(ended);
    waiting.clear();
    settle();
  };
  const ready = await new Promise<Readonly<Record<string, unknown>>>((resolve, reject) => {
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error('The data does not open.')));
    worker.once('message', (first: unknown) => resolve(fields(first)));
  });
  worker.removeAllListeners();
  worker.on('error', (error) => end(error instanceof Error ? error : new Error(String(error))));
  worker.on('exit', () => end(new Error('The data is closed.')));
  worker.on('message', (answer: unknown) => {
    const { id, value, error } = fields(answer);
    if (typeof id !== 'number') return;
    const one = waiting.get(id);
    waiting.delete(id);
    settle();
    if (typeof error === 'string') one?.fail(new Error(error));
    else one?.done(value);
  });
  settle();
  let count = 0;
  const ask: Line['ask'] = (method, ...args) =>
    new Promise((done, fail) => {
      if (ended) return fail(ended);
      count += 1;
      waiting.set(count, { done, fail });
      worker.ref();
      worker.postMessage({ id: count, method, args } satisfies Ask);
    });
  return {
    ...(typeof ready.readOnly === 'string' ? { readOnly: ready.readOnly } : {}),
    ask,
    close: async () => {
      if (ended) return;
      await ask('close');
      await worker.terminate();
    },
  };
}

export interface NotesLine extends NotesRepository {
  readonly search: (query: string, most?: number) => Promise<readonly NotesHit[]>;
  /** What a note says; null of one that is locked or gone. */
  readonly text: (id: string) => Promise<string | null>;
}

/** The notes in SQLite, from a program whose window never waits for the disk. */
export async function connectNotes(
  place: Place & { readonly before?: string },
  script: URL = OWN,
): Promise<NotesLine> {
  const { readOnly, ask, close } = await connect({ ...place, kind: 'notes' }, script);
  return {
    ...(readOnly === undefined ? {} : { readOnly }),
    // The other end is this package itself, and has read and checked what it sends.
    load: async () =>
      withFiles(
        (await ask('index')) as NotesIndex | null,
        new Files(join(dirname(place.file), 'files')),
        true,
      ),
    save: async (change) => void (await ask('save', change)),
    search: async (query, most) => (await ask('search', query, most)) as readonly NotesHit[],
    text: async (id) => (await ask('text', id)) as string | null,
    close,
  };
}

export interface CalendarLine extends CalendarRepository {
  readonly search: (query: string, most?: number) => Promise<readonly CalendarEvent[]>;
}

/** The events in SQLite, in the same way. */
export async function connectCalendar(place: Place, script: URL = OWN): Promise<CalendarLine> {
  const { readOnly, ask, close } = await connect({ ...place, kind: 'calendar' }, script);
  return {
    ...(readOnly === undefined ? {} : { readOnly }),
    load: async () => (await ask('load')) as CalendarLibrary | null,
    save: async (change) => void (await ask('save', change)),
    search: async (query, most) => (await ask('search', query, most)) as readonly CalendarEvent[],
    close,
  };
}

export interface RemindersLine extends RemindersRepository {
  readonly search: (query: string, most?: number) => Promise<readonly Reminder[]>;
}

/** The reminders in SQLite, in the same way. */
export async function connectReminders(place: Place, script: URL = OWN): Promise<RemindersLine> {
  const { readOnly, ask, close } = await connect({ ...place, kind: 'reminders' }, script);
  return {
    ...(readOnly === undefined ? {} : { readOnly }),
    load: async () => (await ask('load')) as RemindersLibrary | null,
    save: async (change) => void (await ask('save', change)),
    search: async (query, most) => (await ask('search', query, most)) as readonly Reminder[],
    close,
  };
}

/** What is known of the recordings, in the same way. */
export async function connectVoice(place: Place, script: URL = OWN): Promise<VoiceRepository> {
  const { readOnly, ask, close } = await connect({ ...place, kind: 'voice' }, script);
  return {
    ...(readOnly === undefined ? {} : { readOnly }),
    load: async () => (await ask('load')) as VoiceLibrary | null,
    save: async (change) => void (await ask('save', change)),
    close,
  };
}

export interface MailLine extends MailRepository {
  readonly accounts: () => Promise<MailLibrary['accounts']>;
  readonly body: (id: string) => Promise<MailBody | null>;
  readonly write: (id: string, body: MailBody) => Promise<void>;
  readonly forget: (ids: readonly string[]) => Promise<void>;
  readonly search: (words: string, most?: number) => Promise<readonly string[]>;
}

/** The mail, in the same way. The texts of messages stay in the thread until they are read. */
export async function connectMail(place: Place, script: URL = OWN): Promise<MailLine> {
  const { readOnly, ask, close } = await connect({ ...place, kind: 'mail' }, script);
  return {
    ...(readOnly === undefined ? {} : { readOnly }),
    load: async () => (await ask('load')) as MailLibrary | null,
    save: async (change) => void (await ask('save', change)),
    accounts: async () => (await ask('accounts')) as MailLibrary['accounts'],
    body: async (id) => (await ask('body', id)) as MailBody | null,
    write: async (id, body) => void (await ask('write', id, body)),
    forget: async (ids) => void (await ask('forget', ids)),
    search: async (words, most) => (await ask('search', words, most)) as readonly string[],
    close,
  };
}
