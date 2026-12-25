/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useControllable } from '../../kit/controllable.js';
import { fileError } from './directory.js';
import {
  FileSystemError,
  validateFileName,
  type FileEntry,
  type FileOpener,
  type FileOperation,
  type FileSystemAdapter,
} from './filesystem.js';
import { formatSize } from './model.js';

export type ConflictChoice = 'replace' | 'keepBoth' | 'skip' | 'stop';

/** A name is taken where something goes, and the person has to say what to do. */
export interface Conflict {
  readonly name: string;
  readonly folder: boolean;
  /** So many are still to come. */
  readonly left: number;
  readonly answer: (choice: ConflictChoice, all: boolean) => void;
}

export interface WorkOptions {
  readonly source: FileSystemAdapter;
  readonly onOperation?: (operation: FileOperation, result: FileEntry | null) => void;
  readonly onError?: (error: unknown) => void;
}

/** Runs operations one after another, and asks where a name is taken. */
export function useWork({ source, onOperation, onError }: WorkOptions) {
  const [failure, fail] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  const [conflict, ask] = React.useState<Conflict | null>(null);
  const task = React.useRef<AbortController | null>(null);
  const can = (type: FileOperation['type']) =>
    !!source.execute && !!source.operations?.includes(type);
  React.useEffect(() => {
    setBusy(false);
    ask(null);
    return () => {
      task.current?.abort();
      task.current = null;
    };
  }, [source]);

  async function run(job: (signal: AbortSignal) => Promise<void>): Promise<void> {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    fail(undefined);
    try {
      await job(controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted) {
        fail(fileError(reason));
        onError?.(reason);
      }
    } finally {
      if (!controller.signal.aborted) {
        task.current = null;
        setBusy(false);
      }
    }
  }

  const execute = async (
    operation: FileOperation,
    signal: AbortSignal,
  ): Promise<FileEntry | null> => {
    if (!source.execute || !can(operation.type)) throw new Error('This action is not available.');
    if ('name' in operation) validateFileName(operation.name);
    const entry = await source.execute(operation, signal);
    signal.throwIfAborted();
    onOperation?.(operation, entry);
    return entry;
  };

  /** Does them all, or as many as the person lets; `done` hears of those that came to be. */
  const perform = (
    operations: readonly FileOperation[],
    names: ReadonlyMap<string, FileEntry>,
    done: (entries: readonly FileEntry[]) => void,
  ) =>
    run(async (signal) => {
      const made: FileEntry[] = [];
      let always: ConflictChoice | undefined;
      try {
        for (const [index, operation] of operations.entries()) {
          try {
            const entry = await execute(operation, signal);
            if (entry) made.push(entry);
          } catch (error) {
            const goes = operation.type === 'move' || operation.type === 'copy';
            if (!goes || !(error instanceof FileSystemError) || error.code !== 'conflict')
              throw error;
            const about = names.get(operation.id);
            const choice =
              always ??
              (await new Promise<ConflictChoice>((resolve) => {
                signal.addEventListener('abort', () => resolve('stop'), { once: true });
                ask({
                  name: about?.name ?? 'This item',
                  folder: about?.type === 'directory',
                  left: operations.length - index - 1,
                  answer: (picked, all) => {
                    if (all) always = picked;
                    ask(null);
                    resolve(picked);
                  },
                });
              }));
            signal.throwIfAborted();
            if (choice === 'stop') break;
            if (choice === 'skip') continue;
            const entry = await execute({ ...operation, conflict: choice }, signal);
            if (entry) made.push(entry);
          }
        }
      } finally {
        // What was done before a fault is done.
        if (!signal.aborted) done(made);
      }
    });

  return { failure, fail, busy, conflict, can, run, execute, perform };
}

const NONE: readonly FileOpener[] = [];

/** The programs for the entry, asked anew for each. */
export function useOpeners(
  source: FileSystemAdapter,
  entry: FileEntry | undefined,
  onError?: (error: unknown) => void,
) {
  const [found, setFound] = React.useState<{
    readonly id: string;
    readonly openers: readonly FileOpener[];
  }>();
  const [revision, again] = React.useReducer((count: number) => count + 1, 0);
  const latest = React.useRef(entry);
  latest.current = entry;
  const report = React.useRef(onError);
  report.current = onError;
  const id = entry && !entry.inTrash && entry.type === 'file' ? entry.id : undefined;
  React.useEffect(() => {
    const about = latest.current;
    if (id === undefined || !about || !source.openers) return undefined;
    let gone = false;
    source.openers(about).then(
      (openers) => {
        if (!gone) setFound({ id, openers });
      },
      (error: unknown) => report.current?.(error),
    );
    return () => {
      gone = true;
    };
  }, [source, id, revision]);
  return { openers: found && found.id === id ? found.openers : NONE, again };
}

/** “34 GB available”, asked again when the folder has more or fewer entries. */
export function useSpace(
  source: FileSystemAdapter,
  id: string,
  count: number | undefined,
  onError?: (error: unknown) => void,
): string | undefined {
  const [left, setLeft] = React.useState<number | null>(null);
  const report = React.useRef(onError);
  report.current = onError;
  React.useEffect(() => {
    let gone = false;
    source.space?.(id).then(
      (bytes) => {
        if (!gone) setLeft(bytes);
      },
      (error: unknown) => {
        if (gone) return;
        setLeft(null);
        report.current?.(error);
      },
    );
    return () => {
      gone = true;
    };
  }, [source, id, count]);
  return left === null || !source.space ? undefined : `${formatSize(left)} available`;
}

/** The entry that leads, and all that are chosen with it. */
export function useChosen(
  controlled: string | null | undefined,
  onChange: ((id: string | null) => void) | undefined,
) {
  const [lead, setLead] = useControllable<string | null>(controlled, null, onChange);
  const [marked, mark] = React.useState<readonly string[]>([]);
  const selected = React.useMemo(
    () => (lead === null ? [] : marked.includes(lead) ? marked : [lead]),
    [lead, marked],
  );
  const choose = (ids: readonly string[], id: string | null = ids.at(-1) ?? null): void => {
    mark(ids);
    setLead(id);
  };
  return { lead, selected, choose };
}
