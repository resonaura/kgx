/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DiskCommit, DiskStorage } from './storage.js';

const TREE = 'tree';
const BYTES = 'bytes';

const answer = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB')));
  });

/** A disk in the IndexedDB of a page. One transaction holds a commit, so none is kept in part. */
export class PageDiskStorage implements DiskStorage {
  private opened: Promise<IDBDatabase> | undefined;

  constructor(
    private readonly name: string,
    private readonly factory: IDBFactory = indexedDB,
  ) {}

  async load(): Promise<string | null> {
    const store = (await this.open()).transaction(TREE).objectStore(TREE);
    const tree: unknown = await answer<unknown>(store.get(TREE));
    return typeof tree === 'string' ? tree : null;
  }

  async bytes(id: string): Promise<Uint8Array | undefined> {
    const store = (await this.open()).transaction(BYTES).objectStore(BYTES);
    const bytes: unknown = await answer<unknown>(store.get(id));
    return bytes instanceof Uint8Array ? bytes : undefined;
  }

  async commit({ tree, added, dropped }: DiskCommit): Promise<void> {
    const change = (await this.open()).transaction([TREE, BYTES], 'readwrite');
    const done = new Promise<void>((resolve, reject) => {
      change.addEventListener('complete', () => resolve());
      change.addEventListener('abort', () => reject(change.error ?? new Error('IndexedDB')));
    });
    change.objectStore(TREE).put(tree, TREE);
    const files = change.objectStore(BYTES);
    for (const [id, bytes] of added) files.put(bytes, id);
    for (const id of dropped) files.delete(id);
    await done;
  }

  private open(): Promise<IDBDatabase> {
    if (this.opened) return this.opened;
    const request = this.factory.open(this.name, 1);
    request.addEventListener('upgradeneeded', () => {
      request.result.createObjectStore(TREE);
      request.result.createObjectStore(BYTES);
    });
    this.opened = answer(request);
    // The next call tries again.
    this.opened.catch(() => {
      this.opened = undefined;
    });
    return this.opened;
  }
}
