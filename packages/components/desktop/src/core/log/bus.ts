/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LogEntry } from './types.js';

/** So much is kept for a program that looks at the messages later. */
const KEPT = 20_000;

type Said = Omit<LogEntry, 'time' | 'subsystem' | 'category'> &
  Partial<Pick<LogEntry, 'time' | 'subsystem' | 'category'>>;

/** What the parts of the system say of their work. Nothing is written to a disk, and nothing leaves it. */
export class OsLog {
  private kept: LogEntry[] = [];
  private readonly listeners = new Set<(entries: readonly LogEntry[]) => void>();
  private readonly fallen = new Set<(error: Error, process: string) => void>();
  private waiting: LogEntry[] = [];

  /** The newest are told together: a storm of messages is not to stop what it speaks of. */
  write({ time = Date.now(), subsystem = '', category = '', ...rest }: Said): void {
    const entry: LogEntry = { ...rest, time, subsystem, category };
    this.kept.push(entry);
    if (this.kept.length > KEPT * 1.25) this.kept = this.kept.slice(-KEPT);
    if (this.listeners.size === 0) return;
    if (this.waiting.length === 0) queueMicrotask(() => this.tell());
    this.waiting.push(entry);
  }

  private tell(): void {
    const entries = this.waiting;
    this.waiting = [];
    for (const listener of this.listeners) listener(entries);
  }

  /** A program fell. It is said, and whoever writes reports makes one of it. */
  fell(error: Error, process: string): void {
    if (this.fallen.size === 0)
      this.write({ level: 'fault', process, category: 'crash', message: String(error) });
    for (const listener of this.fallen) listener(error, process);
  }
  onFall(listener: (error: Error, process: string) => void): () => void {
    this.fallen.add(listener);
    return () => void this.fallen.delete(listener);
  }

  recent(): readonly LogEntry[] {
    return this.kept.slice(-KEPT);
  }

  follow(listener: (entries: readonly LogEntry[]) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
}

/** The one of this system. */
export const osLog = new OsLog();
