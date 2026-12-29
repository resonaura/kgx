/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LogEntry } from '../../../core/log/types.js';

export interface Line extends LogEntry {
  readonly id: number;
}

/** So many messages are held, and up to half as many again until they are cut together. */
export const HELD = 100_000;

/**
 * The messages of a stream and those of them that are shown. New ones are looked at once, so a long
 * list costs no more than a short one; only another wish goes through all of them.
 */
export class LogBook {
  private lines: Line[] = [];
  private next = 1;
  /** Not to be kept: it is the same list for as long as it only grows. */
  shown: Line[] = [];

  constructor(
    private fits: (entry: LogEntry) => boolean,
    private readonly held = HELD,
  ) {}

  get size(): number {
    return this.lines.length;
  }

  add(entries: readonly LogEntry[]): void {
    for (const entry of entries) {
      const line = { ...entry, id: this.next };
      this.next += 1;
      this.lines.push(line);
      if (this.fits(line)) this.shown.push(line);
    }
    if (this.lines.length > this.held * 1.5) this.cut();
  }

  private cut(): void {
    this.lines = this.lines.slice(-this.held);
    const first = this.lines[0]?.id ?? this.next;
    const from = this.shown.findIndex(({ id }) => id >= first);
    this.shown = from < 0 ? [] : this.shown.slice(from);
  }

  want(fits: (entry: LogEntry) => boolean): void {
    this.fits = fits;
    this.shown = this.lines.filter(fits);
  }

  clear(): void {
    this.lines = [];
    this.shown = [];
  }

  /** The numbers only grow, so it is found without going through them. */
  at(id: number): number {
    let from = 0;
    let to = this.shown.length - 1;
    while (from <= to) {
      const middle = (from + to) >> 1;
      const found = this.shown[middle]?.id ?? 0;
      if (found === id) return middle;
      if (found < id) from = middle + 1;
      else to = middle - 1;
    }
    return -1;
  }
}

const two = (value: number, length = 2): string => String(value).padStart(length, '0');
/** To the thousandth of a second, the same in every country so that columns stay in line. */
export function clockOf(time: number): string {
  const at = new Date(time);
  return `${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}.${two(at.getMilliseconds(), 3)}`;
}

/** As a line of text, for other programs. */
export function lineText(line: LogEntry): string {
  const { level, time, process, pid, library, subsystem, category, message } = line;
  const day = new Date(time);
  const date = `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;
  const from = [subsystem, category].filter(Boolean).join(':');
  return [
    `${date} ${clockOf(time)}`,
    level.padEnd(7),
    `${process}${pid === undefined ? '' : `[${pid}]`}${library ? ` (${library})` : ''}`,
    ...(from ? [`[${from}]`] : []),
    message,
  ].join('  ');
}
