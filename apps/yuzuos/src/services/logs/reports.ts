/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { open, readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { LogReport, ReportKind } from '@kgx/desktop/programs';
import { journalEntry } from './journal.js';
import { isMissing, said as run } from './run.js';

const MOST = 200;
/** Of a long file the end is read: what is new stands there. */
const TAIL = 2 * 1024 * 1024;
/** What the kernel says of something that does not go on. */
const HUNG = 'blocked for more than|soft lockup|hard LOCKUP|rcu.*stall';

export interface ReportPlaces {
  readonly logs: string;
  /** Where dumps of the kernel are put, and by whom. */
  readonly dumps: readonly string[];
}
export const PLACES: ReportPlaces = {
  logs: '/var/log',
  dumps: ['/var/lib/systemd/pstore', '/sys/fs/pstore', '/var/crash'],
};

const numberOf = (value: unknown): number => (typeof value === 'number' ? value : Number(value));

/** The list of `coredumpctl list --json=short`. */
export function crashes(text: string): readonly LogReport[] {
  const list: unknown = JSON.parse(text || '[]');
  if (!Array.isArray(list)) return [];
  return list.flatMap((one: unknown): readonly LogReport[] => {
    if (typeof one !== 'object' || one === null) return [];
    const { time, pid, exe, size }: Record<string, unknown> = { ...one };
    const at = Math.floor(numberOf(time) / 1000);
    if (typeof exe !== 'string' || !Number.isFinite(at)) return [];
    const process = basename(exe);
    const bytes = numberOf(size);
    return [
      {
        id: `core:${numberOf(pid)}:${at}`,
        kind: 'crash',
        name: `${process}-${new Date(at).toISOString().slice(0, 19).replaceAll(':', '')}`,
        process,
        time: at,
        ...(bytes > 0 ? { bytes } : {}),
      },
    ];
  });
}

/** The texts in a folder and in those right in it. What may not be read is left out. */
async function filesIn(folder: string, kind: ReportKind, deep = 1): Promise<readonly LogReport[]> {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch {
    // It is not there, or not for this person.
    return [];
  }
  const found = await Promise.all(
    entries.map(async (entry): Promise<readonly LogReport[]> => {
      const path = join(folder, entry.name);
      // The journal is no text, and what is packed would have to be unpacked first.
      if (entry.isDirectory())
        return deep > 0 && entry.name !== 'journal' ? filesIn(path, kind, deep - 1) : [];
      if (!entry.isFile() || /\.(gz|xz|zst|bz2|journal~?)$|^(wtmp|btmp|lastlog)/.test(entry.name))
        return [];
      try {
        const file = await open(path);
        try {
          const { mtimeMs, size } = await file.stat();
          return size === 0
            ? []
            : [{ id: `file:${path}`, kind, name: entry.name, time: mtimeMs, bytes: size, path }];
        } finally {
          await file.close();
        }
      } catch {
        // This one belongs to the system alone.
        return [];
      }
    }),
  );
  return found.flat();
}

/** Asks a program that may not be on this computer; then it has nothing to tell. */
async function asked(command: string, args: readonly string[]): Promise<string> {
  try {
    return await run(command, args);
  } catch (error) {
    // Both end with a fault where they simply have found nothing.
    if (isMissing(error) || (error instanceof Error && 'code' in error && error.code === 1))
      return '';
    throw error;
  }
}

const seconds = (time: number): string => `@${Math.floor(time / 1000)}`;

export async function listReports(places: ReportPlaces = PLACES): Promise<readonly LogReport[]> {
  const [cores, hung, logs, dumps] = await Promise.all([
    asked('coredumpctl', ['list', '--json=short', '--no-pager', `-n${MOST}`]),
    asked('journalctl', ['-k', '-o', 'json', '--no-pager', `-n${MOST}`, `--grep=${HUNG}`]),
    filesIn(places.logs, 'log'),
    Promise.all(places.dumps.map((folder) => filesIn(folder, 'diagnostic'))),
  ]);
  const spins = hung.split('\n').flatMap((line): readonly LogReport[] => {
    const entry = line ? journalEntry(line) : null;
    if (!entry) return [];
    const process = /(?:task |\[)([^\s:\]]+)(?::\d+)?/.exec(entry.message)?.[1] ?? 'kernel';
    return [{ id: `spin:${entry.time}`, kind: 'spin', name: process, process, time: entry.time }];
  });
  return [
    ...crashes(cores),
    ...spins,
    ...logs.toSorted((a, b) => b.time - a.time).slice(0, MOST),
    ...dumps.flat(),
    { id: 'system', kind: 'system', name: 'system.log', time: Date.now() },
  ];
}

export async function readReportOf({ id, path }: LogReport): Promise<string> {
  const [kind, ...rest] = id.split(':');
  if (path !== undefined) return tail(path);
  if (kind === 'system')
    return run('journalctl', ['-b', '-n', '5000', '-o', 'short-precise', '--no-pager']);
  if (kind === 'spin') {
    const time = Number(rest[0]);
    return run('journalctl', [
      '-k',
      '-o',
      'short-precise',
      '--no-pager',
      `--since=${seconds(time - 5000)}`,
      `--until=${seconds(time + 15_000)}`,
    ]);
  }
  const [pid = '', at = ''] = rest;
  const time = Number(at);
  // The same number may have fallen more than once.
  return run('coredumpctl', [
    'info',
    pid,
    '--no-pager',
    `--since=${seconds(time - 1000)}`,
    `--until=${seconds(time + 2000)}`,
  ]);
}

async function tail(path: string): Promise<string> {
  const { size } = await stat(path);
  const file = await open(path);
  try {
    const from = Math.max(0, size - TAIL);
    const bytes = Buffer.alloc(size - from);
    const { bytesRead } = await file.read(bytes, 0, bytes.length, from);
    const text = bytes.subarray(0, bytesRead).toString('utf8');
    // The first line may have lost its beginning.
    return from > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } finally {
    await file.close();
  }
}
