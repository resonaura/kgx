/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { hostname } from 'node:os';
import type { LogEntry, LogPort, LogWatcher } from '@kgx/desktop/programs';
import { journalEntry, kernelEntry, Lines } from './journal.js';
import { listReports, readReportOf } from './reports.js';
import { isMissing } from './run.js';

/** So many of the messages before are shown as well. */
const BEFORE = 2000;

interface Source {
  readonly command: string;
  readonly args: readonly string[];
  readonly read: (line: string) => LogEntry | null;
}
export const JOURNAL: Source = {
  command: 'journalctl',
  args: ['-f', '-o', 'json', '--no-pager', '-n', String(BEFORE)],
  read: journalEntry,
};
const KERNEL: Source = {
  command: 'dmesg',
  args: ['--follow', '--decode', '--time-format', 'iso'],
  read: kernelEntry,
};

/** Follows the first of these that the computer has, until it is stopped. */
export function followLines(
  [source, ...others]: readonly Source[],
  watcher: LogWatcher,
): () => void {
  if (!source) return () => undefined;
  const { command, args, read } = source;
  const child = spawn(command, args, {
    env: { ...process.env, LC_ALL: 'C.UTF-8' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lines = new Lines();
  let over = false;
  let next: (() => void) | undefined;
  let errors = '';
  child.stdout.setEncoding('utf8').on('data', (part: string) => {
    if (over) return;
    const entries = lines.push(part).flatMap((line) => read(line) ?? []);
    if (entries.length > 0) watcher.entries(entries);
  });
  child.stderr.setEncoding('utf8').on('data', (part: string) => {
    errors = (errors + part).slice(-2000);
    // The journal says so by itself, and goes on with those of the person.
    if (!over && /not seeing messages from other users/.test(errors)) {
      errors = '';
      watcher.trouble({
        text: 'Only your own messages are shown: this account may not read those of the system.',
      });
    }
  });
  child.once('error', (error) => {
    if (over) return;
    over = true;
    if (isMissing(error) && others.length > 0) next = followLines(others, watcher);
    else
      watcher.trouble(
        isMissing(error)
          ? {
              text: 'This computer has no `{name}`, which its messages come from.',
              values: { name: command },
            }
          : error.message,
      );
  });
  child.once('close', () => {
    if (over) return;
    over = true;
    watcher.trouble(errors.trim() || { text: 'The stream of messages ended.' });
  });
  return () => {
    over = true;
    child.kill();
    next?.();
  };
}

/** The journal of this computer, with the reports that it keeps of what went wrong. */
export const systemLogs = (): LogPort => ({
  device: { name: hostname(), kind: 'computer' },
  follow: (watcher) => followLines([JOURNAL, KERNEL], watcher),
  reports: () => listReports(),
  read: readReportOf,
});
