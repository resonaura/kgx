/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { unlessMissing } from './errors.js';

/** The tags of files, by their paths. They go along with what this system moves. */
export class TagBook {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {}

  async all(): Promise<ReadonlyMap<string, readonly string[]>> {
    await this.queue.catch(() => undefined);
    return this.read();
  }

  set(path: string, tags: readonly string[]): Promise<void> {
    return this.change((book) => {
      if (tags.length === 0) book.delete(path);
      else book.set(path, tags);
    });
  }

  /** Takes the tags of `from`, and of all below it, to `to`; a copy leaves them there as well. */
  carry(from: string, to: string, copy = false): Promise<void> {
    return this.change((book) => {
      const moved = [...book].filter(([path]) => path === from || path.startsWith(`${from}/`));
      for (const [path, tags] of moved) {
        if (!copy) book.delete(path);
        book.set(to + path.slice(from.length), tags);
      }
    });
  }

  forget(from: string): Promise<void> {
    return this.change((book) => {
      for (const path of book.keys()) {
        if (path === from || path.startsWith(`${from}/`)) book.delete(path);
      }
    });
  }

  private async read(): Promise<Map<string, readonly string[]>> {
    const text = await unlessMissing(readFile(this.file, 'utf8'));
    const book = new Map<string, readonly string[]>();
    if (text === undefined) return book;
    const saved: unknown = JSON.parse(text);
    if (typeof saved !== 'object' || saved === null) return book;
    for (const [path, tags] of Object.entries(saved)) {
      if (Array.isArray(tags))
        book.set(
          path,
          tags.filter((tag): tag is string => typeof tag === 'string'),
        );
    }
    return book;
  }

  /** Reads the book anew each time: another program may have written to it. */
  private change(act: (book: Map<string, readonly string[]>) => void): Promise<void> {
    const next = this.queue
      .catch(() => undefined)
      .then(async () => {
        const book = await this.read();
        const before = JSON.stringify([...book]);
        act(book);
        if (JSON.stringify([...book]) === before) return;
        await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
        const fresh = `${this.file}.${process.pid}.new`;
        try {
          await writeFile(fresh, JSON.stringify(Object.fromEntries(book)), { mode: 0o600 });
          await rename(fresh, this.file);
        } finally {
          await rm(fresh, { force: true });
        }
      });
    this.queue = next;
    return next;
  }
}
