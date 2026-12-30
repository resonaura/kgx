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
  type FileWatch,
} from './filesystem.js';
import { formatSize, itemCount } from './model.js';
import { useUiLanguage } from '../../provider/language.js';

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

/** How far a change is that takes long. */
export interface FileProgress {
  readonly type: FileOperation['type'];
  readonly name: string;
  /** So many are still to come. */
  readonly left: number;
  readonly done: number;
  readonly total: number;
  readonly stop: () => void;
}

/** A change that takes longer than this is shown, and the person may do other things meanwhile. */
const LONG_MS = 500;
const STEP_MS = 100;

interface Answer {
  readonly choice: ConflictChoice;
  readonly all: boolean;
}

type Job = (signal: AbortSignal, aside: () => void) => Promise<void>;

/** Runs operations one after another, and asks where a name is taken. */
export function useWork({ source, onOperation, onError }: WorkOptions) {
  const [failure, fail] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  const [conflicts, ask] = React.useState<readonly Conflict[]>([]);
  const [progress, show] = React.useState<FileProgress | null>(null);
  const tasks = React.useRef(new Set<AbortController>());
  /** Nothing else begins before this one is done, or is known to take long. */
  const first = React.useRef<AbortController | null>(null);
  const can = (type: FileOperation['type']) =>
    !!source.execute && !!source.operations?.includes(type);
  React.useEffect(() => {
    const { current: all } = tasks;
    setBusy(false);
    ask([]);
    show(null);
    return () => {
      for (const task of all) task.abort();
      all.clear();
      first.current = null;
    };
  }, [source]);

  async function run(job: Job): Promise<void> {
    if (first.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    const aside = (): void => {
      if (first.current !== controller) return;
      first.current = null;
      setBusy(false);
    };
    tasks.current.add(controller);
    first.current = controller;
    setBusy(true);
    fail(undefined);
    try {
      await job(signal, aside);
    } catch (reason) {
      if (!signal.aborted) {
        fail(fileError(reason));
        onError?.(reason);
      }
    } finally {
      tasks.current.delete(controller);
      aside();
    }
  }

  const execute = async (
    operation: FileOperation,
    signal: AbortSignal,
    watch?: FileWatch,
  ): Promise<FileEntry | null> => {
    if (!source.execute || !can(operation.type)) throw new Error('This action is not available.');
    if ('name' in operation) validateFileName(operation.name);
    const entry = await source.execute(operation, signal, watch);
    if (!signal.aborted) onOperation?.(operation, entry);
    return entry;
  };

  const choiceFor = (about: FileEntry | undefined, left: number, signal: AbortSignal) =>
    new Promise<Answer>((resolve) => {
      const stop = (): void => resolve({ choice: 'stop', all: true });
      if (signal.aborted) return stop();
      signal.addEventListener('abort', stop, { once: true });
      const question: Conflict = {
        name: about?.name ?? 'This item',
        folder: about?.type === 'directory',
        left,
        answer: (choice, all) => {
          ask((was) => was.filter((one) => one !== question));
          resolve({ choice, all });
        },
      };
      ask((was) => [...was, question]);
    });

  /**
   * Does them all, or as many as the person lets, also when the window is gone meanwhile. `done`
   * hears of those that came to be, and whether the person went on to other things.
   */
  const perform = (
    operations: readonly FileOperation[],
    names: ReadonlyMap<string, FileEntry>,
    done: (entries: readonly FileEntry[], long: boolean) => void,
  ) =>
    run(async (signal, aside) => {
      const made: FileEntry[] = [];
      const stopper = new AbortController();
      const stop = (): void => stopper.abort();
      const began = Date.now();
      let [told, always]: [number, ConflictChoice | undefined] = [0, undefined];
      const about = (operation: FileOperation) =>
        'id' in operation ? names.get(operation.id) : undefined;
      try {
        for (const [index, operation] of operations.entries()) {
          const left = operations.length - index - 1;
          const watch: FileWatch = {
            stop: stopper.signal,
            onProgress: (now, total) => {
              const time = Date.now();
              if (signal.aborted || time - began < LONG_MS || time - told < STEP_MS) return;
              told = time;
              aside();
              const { type } = operation;
              const name = about(operation)?.name ?? '';
              show({ type, name, left, done: now, total, stop });
            },
          };
          if (stopper.signal.aborted) break;
          try {
            const entry = await execute(operation, signal, watch);
            if (entry) made.push(entry);
          } catch (error) {
            const goes = operation.type === 'move' || operation.type === 'copy';
            if (!goes || !(error instanceof FileSystemError) || error.code !== 'conflict')
              throw error;
            const answer: Answer = always
              ? { choice: always, all: true }
              : await choiceFor(about(operation), left, signal);
            const { choice } = answer;
            if (answer.all) always = choice;
            if (choice === 'stop') break;
            if (choice === 'skip') continue;
            const entry = await execute({ ...operation, conflict: choice }, signal, watch);
            if (entry) made.push(entry);
          }
        }
      } catch (error) {
        if (!stopper.signal.aborted) throw error;
      } finally {
        // What was done before a fault is done.
        if (!signal.aborted) {
          show((was) => (was?.stop === stop ? null : was));
          done(made, told > 0);
        }
      }
    });

  return {
    failure,
    fail,
    busy,
    conflict: conflicts[0] ?? null,
    progress,
    can,
    run,
    execute,
    perform,
  };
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
  const language = useUiLanguage();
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
  return left === null || !source.space
    ? undefined
    : language.say('{size} available', { size: formatSize(left, language) });
}

/** A name that none of these entries has: `New Folder 2`. */
export function freeName(entries: Iterable<FileEntry>, stem: string, end = ''): string {
  const names = new Set([...entries].map(({ name }) => name.toLowerCase()));
  for (let count = 1; ; count += 1) {
    const name = `${stem}${count === 1 ? '' : ` ${count}`}${end}`;
    if (!names.has(name.toLowerCase())) return name;
  }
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

/** “1.2 GB, 340 items” for a folder, with an ellipsis as long as it still grows. */
export function useMeasure(source: FileSystemAdapter, entry: FileEntry): string | undefined {
  const language = useUiLanguage();
  const [found, setFound] = React.useState<{
    readonly bytes: number;
    readonly items: number;
    readonly whole: boolean;
  }>();
  const about = React.useRef(entry);
  about.current = entry;
  React.useEffect(() => {
    setFound(undefined);
    if (!source.measure || about.current.size !== undefined) return undefined;
    const reading = new AbortController();
    const { signal } = reading;
    source
      .measure(about.current, signal, (bytes, items) => {
        if (!signal.aborted) setFound({ bytes, items, whole: false });
      })
      .then(
        () => setFound((was) => (signal.aborted ? was : was && { ...was, whole: true })),
        // Without its size the rest is as good.
        () => setFound((was) => (signal.aborted ? was : undefined)),
      );
    return () => reading.abort();
  }, [source, entry.id]);
  if (!found) return undefined;
  const text = `${formatSize(found.bytes, language)}, ${itemCount(found.items, language)}`;
  return found.whole ? text : `${text}…`;
}

/** Runs paste from local staged entries or falls back to the external OS clipboard adapter. */
export function pasteEntries(params: {
  readonly destination: string | undefined;
  readonly clipboard:
    { readonly type: 'copy' | 'move'; readonly entries: readonly FileEntry[] } | undefined;
  readonly source: FileSystemAdapter;
  readonly can: (type: 'copy' | 'move') => boolean;
  readonly carry: (type: 'move' | 'copy', ids: readonly string[], parentId: string) => void;
  readonly clear: () => void;
}): void {
  const { destination, clipboard, source, can, carry, clear } = params;
  if (!destination) return;
  if (clipboard && can(clipboard.type)) {
    carry(
      clipboard.type,
      clipboard.entries.map((e) => e.id),
      destination,
    );
    if (clipboard.type === 'move') clear();
  } else if (!clipboard && source.readClipboard) {
    void source.readClipboard().then((ext) => {
      if (ext && ext.ids.length > 0 && can(ext.type)) carry(ext.type, ext.ids, destination);
    });
  }
}
