/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, watch, type FSWatcher } from 'node:fs';
import { dirname, relative } from 'node:path';

/** Tells of changes in folders, also of the coming of those that are not there yet. */
export class Watch {
  private readonly open = new Map<string, FSWatcher>();

  constructor(
    private readonly tell: () => void,
    private readonly report: (message: string) => void,
  ) {}

  /** Follows these folders and no others. True when some of them are new. */
  set(folders: readonly string[]): boolean {
    let fresh = false;
    const wanted = new Map<string, string>();
    for (const folder of new Set(folders)) {
      let at = folder;
      while (!existsSync(at) && dirname(at) !== at) at = dirname(at);
      // Of a folder above, only the step towards the goal matters.
      const step = relative(at, folder).split('/')[0] ?? '';
      wanted.set(`${at}\n${step}`, at);
    }
    for (const [key, watcher] of this.open) {
      if (wanted.has(key)) continue;
      watcher.close();
      this.open.delete(key);
    }
    for (const [key, at] of wanted) {
      if (this.open.has(key)) continue;
      const step = key.slice(at.length + 1);
      try {
        const watcher = watch(at, { persistent: false }, (_event, name) => {
          if (step === '' || name === null || name === step) this.tell();
        });
        watcher.on('error', () => {
          watcher.close();
          this.open.delete(key);
        });
        this.open.set(key, watcher);
        fresh = true;
      } catch (error) {
        this.report(`${at} is not watched: ${String(error)}`);
      }
    }
    return fresh;
  }

  close(): void {
    for (const watcher of this.open.values()) watcher.close();
    this.open.clear();
  }
}
