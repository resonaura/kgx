/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { basename } from 'node:path';
import type { LogEntry, LogLevel } from '@kgx/desktop/programs';

/** The priorities of syslog, from "the system cannot be used" to "only for its author". */
const LEVELS: readonly LogLevel[] = [
  'fault',
  'fault',
  'fault',
  'error',
  'error',
  'default',
  'info',
  'debug',
];
const LONGEST = 16_000;

/** What the journal tells of a message beside what has a place of its own. */
const MORE: Readonly<Record<string, string>> = {
  _HOSTNAME: 'Host',
  _UID: 'User ID',
  _TRANSPORT: 'Transport',
  _CMDLINE: 'Command',
  _KERNEL_DEVICE: 'Device',
  CODE_FILE: 'Source',
  CODE_FUNC: 'Function',
  ERRNO: 'Error Number',
};

/** Fields are texts, or lists of bytes where they are none that can be printed, or lists of both. */
function fieldOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  if (value.every((one): one is number => typeof one === 'number'))
    return Buffer.from(value).toString('utf8');
  return value.map(fieldOf).join('\n');
}

/** One line of `journalctl -o json`. */
export function journalEntry(line: string): LogEntry | null {
  let read: unknown;
  try {
    read = JSON.parse(line);
  } catch {
    // It was cut off as the program ended.
    return null;
  }
  if (typeof read !== 'object' || read === null) return null;
  const fields: Record<string, unknown> = { ...read };
  const of = (name: string): string => fieldOf(fields[name]);
  const time = Number(of('_SOURCE_REALTIME_TIMESTAMP') || of('__REALTIME_TIMESTAMP')) / 1000;
  if (!Number.isFinite(time) || time <= 0) return null;
  const kernel = of('_TRANSPORT') === 'kernel';
  const file = of('_EXE');
  const pid = Number(of('_PID') || of('SYSLOG_PID'));
  const more: Record<string, string> = {};
  for (const [name, label] of Object.entries(MORE)) {
    const value = of(name);
    if (value) more[label] = value;
  }
  const activity = of('_SYSTEMD_INVOCATION_ID');
  return {
    time,
    level: LEVELS[Number(of('PRIORITY') || 6)] ?? 'default',
    process: of('_COMM') || of('SYSLOG_IDENTIFIER') || (kernel ? 'kernel' : 'unknown'),
    ...(pid > 0 ? { pid } : {}),
    ...(file ? { library: basename(file) } : {}),
    subsystem: of('_SYSTEMD_USER_UNIT') || of('_SYSTEMD_UNIT') || (kernel ? 'kernel' : ''),
    category: of('_KERNEL_SUBSYSTEM') || of('SYSLOG_IDENTIFIER'),
    message: of('MESSAGE').slice(0, LONGEST),
    ...(activity ? { activity } : {}),
    ...(Object.keys(more).length > 0 ? { more } : {}),
  };
}

const WORDS: Readonly<Record<string, LogLevel>> = {
  emerg: 'fault',
  alert: 'fault',
  crit: 'fault',
  err: 'error',
  warn: 'error',
  notice: 'default',
  info: 'info',
  debug: 'debug',
};
/** `kern  :warn  : 2026-12-29T10:00:00,123456+00:00 usb 1-1: words` */
const KERNEL = /^(\w+)\s*:(\w+)\s*:\s*(\d{4}-\d\d-\d\dT[\d:]+)[,.](\d{3})\d*(\S*)\s+(.*)$/;

/** One line of `dmesg --decode --time-format iso`, for computers without a journal. */
export function kernelEntry(line: string): LogEntry | null {
  const [, facility = '', level = '', day, ms, zone, words = ''] = KERNEL.exec(line) ?? [];
  const time = Date.parse(`${day}.${ms}${zone}`);
  if (Number.isNaN(time)) return null;
  const [, part = '', message = words] = /^([\w./ -]{1,40}?): (.+)$/.exec(words) ?? [];
  return {
    time,
    level: WORDS[level] ?? 'default',
    process: facility === 'kern' ? 'kernel' : facility,
    subsystem: 'kernel',
    category: part,
    message,
  };
}

/** Cuts a stream of text in lines. What has no end yet waits for the rest. */
export class Lines {
  private rest = '';

  push(part: string): readonly string[] {
    const lines = (this.rest + part).split('\n');
    this.rest = lines.pop() ?? '';
    return lines.filter((line) => line !== '');
  }
}
