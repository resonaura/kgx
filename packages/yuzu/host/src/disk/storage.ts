/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface DiskCommit {
  /** The whole tree as text. */
  readonly tree: string;
  readonly added: ReadonlyMap<string, Uint8Array>;
  readonly dropped: readonly string[];
}

/** Where a virtual disk is kept. The bytes of its files lie beside its tree. */
export interface DiskStorage {
  /** The tree of the last commit, or null for a new disk. */
  load(): Promise<string | null>;
  bytes(id: string): Promise<Uint8Array | undefined>;
  /** Keeps all of it, or nothing of it when it fails. */
  commit(change: DiskCommit): Promise<void>;
}

export class MemoryDiskStorage implements DiskStorage {
  private tree: string | null = null;
  private readonly files = new Map<string, Uint8Array>();

  constructor(tree: string | null = null) {
    this.tree = tree;
  }

  load(): Promise<string | null> {
    return Promise.resolve(this.tree);
  }

  bytes(id: string): Promise<Uint8Array | undefined> {
    return Promise.resolve(this.files.get(id));
  }

  commit({ tree, added, dropped }: DiskCommit): Promise<void> {
    this.tree = tree;
    for (const [id, bytes] of added) this.files.set(id, bytes);
    for (const id of dropped) this.files.delete(id);
    return Promise.resolve();
  }

  /** For tests: how many files have bytes of their own. */
  get size(): number {
    return this.files.size;
  }
}
