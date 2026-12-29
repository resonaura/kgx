/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue, type Value } from '../../core/value.js';
import type { Message } from '../../locale/messages.js';
import { phrase, type Said } from '../../locale/phrase.js';

/** What a program keeps, whole in memory and saved a moment after each change. */
export interface Kept<State> extends Value<State> {
  /** Saves what waits. */
  readonly flush: () => void | Promise<void>;
  /** Saves what waits, and lets go of where it is kept. */
  readonly close?: () => Promise<void>;
  /** Why it is not kept; null while all is well. */
  readonly problem: Value<Said | null>;
}

/** Where a program keeps what it has. It gets only what is another since the last time. */
export interface Repository<State, Change> {
  /** Null where nothing was kept yet. */
  readonly load: () => Promise<State | null>;
  /** Saves all of the change or nothing of it. */
  readonly save: (change: Change) => Promise<void>;
  /** Why nothing can be saved here, such as data of a newer version. */
  readonly readOnly?: string;
  readonly close: () => Promise<void>;
}

const WAIT = 400;
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export interface KeepTextOptions<State> {
  /** Null where the text is not one of this program. */
  readonly read: (text: string) => State | null;
  readonly write: (state: State) => string;
  readonly first: () => State;
  /** What there is where the text cannot be read. */
  readonly empty: State;
  /** Said when the text cannot be read. */
  readonly unread: Message;
  readonly begin?: (state: State) => State;
}

/** Keeps the state in one text. */
export function keepText<State>(
  port: StorePort,
  { read, write, first, empty, unread, begin = (state) => state }: KeepTextOptions<State>,
): Kept<State> {
  const saved = port.load();
  const known = saved === null ? null : read(saved);
  // What this version cannot read stays as it is: writing would lose it.
  const locked = saved !== null && known === null;
  const problem = createValue<Said | null>(locked ? unread : null);
  const value = createValue(begin(known ?? (locked ? empty : first())));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = (): void => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    if (locked) return;
    try {
      port.save(write(value.state()));
      problem.set(() => null);
    } catch (error) {
      problem.set(() =>
        phrase('The last changes are not saved: {reason}', { reason: reasonOf(error) }),
      );
    }
  };
  value.subscribe(() => {
    timer ??= setTimeout(flush, WAIT);
  });
  return { ...value, flush, problem };
}

export interface KeepOptions<State, Change> {
  /** What is another in `after`; null where nothing is. */
  readonly between: (before: State, after: State) => Change | null;
  /** What a repository has where nothing was kept yet. */
  readonly nothing: State;
  readonly first: () => State;
  readonly begin?: (state: State) => State;
}

/** Keeps the state in a repository. */
export async function keepIn<State, Change>(
  repository: Repository<State, Change>,
  { between, nothing, first, begin = (state) => state }: KeepOptions<State, Change>,
): Promise<Kept<State>> {
  const { readOnly } = repository;
  const problem = createValue<Said | null>(readOnly ?? null);
  const loaded = await repository.load();
  let saved = loaded ?? nothing;
  const value = createValue(begin(loaded ?? first()));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = Promise.resolve();
  const save = async (): Promise<void> => {
    const next = value.state();
    const change = between(saved, next);
    if (!change || readOnly !== undefined) return;
    try {
      await repository.save(change);
      saved = next;
      problem.set(() => null);
    } catch (error) {
      // It waits for the next change, or for the end, and is tried again with it.
      problem.set(() =>
        phrase('The last changes are not saved: {reason}', { reason: reasonOf(error) }),
      );
    }
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    // One after the other: a change is counted from what the one before has saved.
    last = last.then(save);
    return last;
  };
  value.subscribe(() => {
    timer ??= setTimeout(() => void flush(), WAIT);
  });
  if (value.state() !== saved) await flush();
  return {
    ...value,
    flush,
    problem,
    close: async () => {
      await flush();
      await repository.close();
    },
  };
}

/** In the place of a repository that does not open: nothing is kept, and the person is told why. */
export const lost = <State, Change>(state: State, reason: string): Repository<State, Change> => ({
  load: async () => state,
  save: async () => undefined,
  readOnly: reason,
  close: async () => undefined,
});

/** Those of a list that are new or another, and the ids of those that are gone. */
export function listChange<Item extends { readonly id: string }>(
  before: readonly Item[],
  after: readonly Item[],
): { readonly put: readonly Item[]; readonly gone: readonly string[] } {
  const old = new Map(before.map((item) => [item.id, item]));
  const kept = new Set(after.map(({ id }) => id));
  return {
    put: after.filter((item) => old.get(item.id) !== item),
    gone: before.flatMap(({ id }) => (kept.has(id) ? [] : [id])),
  };
}
