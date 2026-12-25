/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { createValue, type Value } from '../../../core/value.js';
import { aged } from './change.js';
import { readLibrary } from './read.js';
import { EMPTY, type Library } from './types.js';

export interface NotesStore extends Value<Library> {
  /** Writes what waits to be saved, before the program ends. */
  readonly flush: () => void | Promise<void>;
  /** Saves what waits, and lets go of where it is kept. */
  readonly close?: () => Promise<void>;
  /** Why notes are not kept; `null` while all is well. */
  readonly problem: Value<string | null>;
}

const WAIT = 400;

/** The library over a place that keeps a text. It is saved a moment after each change. */
export function openNotes(
  port: StorePort,
  first: () => Library = () => EMPTY,
  now: () => number = Date.now,
): NotesStore {
  const saved = port.load();
  const read = saved === null ? null : readLibrary(saved);
  // Notes that this version cannot read stay as they are: writing would lose them.
  const locked = saved !== null && read === null;
  const problem = createValue<string | null>(
    locked
      ? 'The saved notes cannot be read. They are left alone, and new notes are not kept.'
      : null,
  );
  const value = createValue(aged(read ?? (locked ? EMPTY : first()), now()));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = (): void => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    if (locked) return;
    try {
      port.save(JSON.stringify(value.state()));
      problem.set(() => null);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      problem.set(() => `The last changes are not saved: ${reason}`);
    }
  };
  value.subscribe(() => {
    timer ??= setTimeout(flush, WAIT);
  });
  return { ...value, flush, problem };
}
