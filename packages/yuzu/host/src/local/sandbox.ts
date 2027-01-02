/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { realpath } from 'node:fs/promises';
import { join, split } from '../disk/path.js';
import {
  FsError,
  type FsAccess,
  type FsConflict,
  type FsEntry,
  type FsPlaces,
  type FsRights,
  type FsService,
  type FsTrashed,
  type FsWatch,
} from '../port/fs.js';
import { toHostPath, toPosixPath } from './native-path.js';

export interface FsSandboxState {
  /** When `true` (default), paths outside `root` + `extraWritable` are strictly read-only. */
  readonly enabled: boolean;
  /** Canonical POSIX path of the YuzuOS sandbox directory (full read/write). */
  readonly root: string;
  /** Additional canonical POSIX directories allowed for writes (e.g. sandbox trash/data). */
  readonly extraWritable: readonly string[];
}

export interface FsSandboxController {
  readonly state: () => FsSandboxState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly setEnabled: (enabled: boolean) => void;
  readonly isWritableSync: (posixPath: string) => boolean;
  readonly isWritable: (posixPath: string) => Promise<boolean>;
}

export interface FsSandboxOptions {
  readonly root: string;
  readonly extraWritable?: readonly string[];
  /** Defaults to `true` — everything outside the YuzuOS sandbox root is read-only. */
  readonly enabled?: boolean;
  readonly onChange?: (enabled: boolean) => void;
}

const SANDBOX_MSG =
  'Sandbox mode is active: files outside the YuzuOS folder are read-only. Disable Sandbox in Settings to modify host files.';

const norm = (path: string): string => toPosixPath(path);

/** Boundary-aware prefix test so `/tmp/yuzu-evil` never matches `/tmp/yuzu`. */
export function isWithinDirectory(candidate: string, directory: string): boolean {
  const c = norm(candidate);
  const d = norm(directory);
  if (d === '/') return true;
  if (process.platform === 'win32') {
    const cl = c.toLowerCase();
    const dl = d.toLowerCase();
    return cl === dl || cl.startsWith(`${dl}/`);
  }
  return c === d || c.startsWith(`${d}/`);
}

/**
 * Resolves symlinks on the deepest existing ancestor of `posixPath` so symlinks inside the sandbox
 * pointing to host paths outside the sandbox cannot bypass write protection.
 */
export async function resolveCanonicalRealPath(posixPath: string): Promise<string> {
  const canonical = norm(posixPath);
  const parts = split(canonical);
  const tail: string[] = [];
  for (let i = parts.length; i >= 0; i -= 1) {
    const prefix = i === 0 ? '/' : `/${parts.slice(0, i).join('/')}`;
    try {
      const resolved = await realpath(toHostPath(prefix));
      const base = toPosixPath(resolved);
      return tail.length === 0 ? base : tail.reduce((acc, seg) => join(acc, seg), base);
    } catch {
      if (i > 0) tail.unshift(parts[i - 1]!);
    }
  }
  return canonical;
}

/** Creates a live toggleable sandbox controller (enabled by default). */
export function createFsSandbox(options: FsSandboxOptions): FsSandboxController {
  const root = norm(options.root);
  const extraWritable = (options.extraWritable ?? []).map(norm);
  let current: FsSandboxState = {
    enabled: options.enabled ?? true,
    root,
    extraWritable,
  };
  let resolvedRoots: Promise<readonly string[]> | undefined;
  const listeners = new Set<() => void>();

  const getAllowedRoots = (): Promise<readonly string[]> => {
    resolvedRoots ??= Promise.all([root, ...extraWritable].map(resolveCanonicalRealPath)).then(
      (real) => [...new Set([root, ...extraWritable, ...real])],
    );
    return resolvedRoots;
  };

  const isWritableSync = (posixPath: string): boolean => {
    if (!current.enabled) return true;
    return [current.root, ...current.extraWritable].some((dir) =>
      isWithinDirectory(posixPath, dir),
    );
  };

  const isWritable = async (posixPath: string): Promise<boolean> => {
    if (!current.enabled) return true;
    const allowed = await getAllowedRoots();
    const real = await resolveCanonicalRealPath(posixPath);
    return allowed.some((dir) => isWithinDirectory(real, dir));
  };

  return {
    state: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setEnabled(enabled) {
      if (current.enabled === enabled) return;
      current = { ...current, enabled };
      options.onChange?.(enabled);
      for (const listener of Array.from(listeners)) listener();
    },
    isWritableSync,
    isWritable,
  };
}

/**
 * Wraps an `FsService` (such as `LocalFiles`) so that while Sandbox Mode is active, all paths
 * inside YuzuOS retain full file operations while every path outside YuzuOS is strictly read-only.
 */
export class SandboxedFiles implements FsService {
  readonly support;
  readonly places: FsPlaces;
  private readonly watchers = new Set<() => void>();
  private readonly unsubSandbox: () => void;

  constructor(
    private readonly inner: FsService,
    readonly sandbox: FsSandboxController,
  ) {
    this.support = inner.support;
    this.places = inner.places;
    this.unsubSandbox = sandbox.subscribe(() => {
      for (const notify of Array.from(this.watchers)) notify();
    });
  }

  dispose(): void {
    this.unsubSandbox();
    this.watchers.clear();
  }

  private async guardWrite(path: string): Promise<void> {
    if (!(await this.sandbox.isWritable(path))) {
      throw new FsError('protected', norm(path), SANDBOX_MSG);
    }
  }

  private mark(entry: FsEntry): FsEntry {
    if (entry.protected || this.sandbox.isWritableSync(entry.path)) return entry;
    return { ...entry, protected: true };
  }

  async stat(path: string): Promise<FsEntry | null> {
    const entry = await this.inner.stat(path);
    return entry ? this.mark(entry) : null;
  }

  async list(path: string): Promise<readonly FsEntry[]> {
    const entries = await this.inner.list(path);
    if (!this.sandbox.state().enabled) return entries;
    return entries.map((entry) => this.mark(entry));
  }

  read(path: string): Promise<Uint8Array> {
    return this.inner.read(path);
  }

  readText(path: string): Promise<string> {
    return this.inner.readText(path);
  }

  space(path: string): Promise<number | null> {
    return this.inner.space(path);
  }

  async write(path: string, data: Uint8Array | string): Promise<FsEntry> {
    await this.guardWrite(path);
    return this.mark(await this.inner.write(path, data));
  }

  async makeFolder(path: string): Promise<FsEntry> {
    await this.guardWrite(path);
    return this.mark(await this.inner.makeFolder(path));
  }

  async move(from: string, to: string, conflict?: FsConflict, watch?: FsWatch): Promise<FsEntry> {
    await this.guardWrite(from);
    await this.guardWrite(to);
    return this.mark(await this.inner.move(from, to, conflict, watch));
  }

  async copy(from: string, to: string, conflict?: FsConflict, watch?: FsWatch): Promise<FsEntry> {
    // Reading/copying FROM a read-only host path INTO the sandbox is explicitly allowed!
    await this.guardWrite(to);
    return this.mark(await this.inner.copy(from, to, conflict, watch));
  }

  async compress(paths: readonly string[], to: string): Promise<FsEntry> {
    await this.guardWrite(to);
    return this.mark(await this.inner.compress(paths, to));
  }

  async extract(path: string, to: string): Promise<FsEntry> {
    await this.guardWrite(to);
    return this.mark(await this.inner.extract(path, to));
  }

  async tagged(tag: string): Promise<readonly FsEntry[]> {
    const entries = await this.inner.tagged(tag);
    return entries.map((entry) => this.mark(entry));
  }

  async setTags(path: string, tags: readonly string[]): Promise<FsEntry> {
    await this.guardWrite(path);
    return this.mark(await this.inner.setTags(path, tags));
  }

  async remove(path: string): Promise<void> {
    await this.guardWrite(path);
    return this.inner.remove(path);
  }

  async trash(path: string): Promise<FsTrashed> {
    await this.guardWrite(path);
    return this.inner.trash(path);
  }

  trashed(): Promise<readonly FsTrashed[]> {
    return this.inner.trashed();
  }

  async restore(id: string): Promise<FsEntry> {
    if (this.sandbox.state().enabled) {
      const item = (await this.inner.trashed()).find((t) => t.id === id);
      if (item) await this.guardWrite(item.origin);
    }
    return this.mark(await this.inner.restore(id));
  }

  async discard(id: string): Promise<void> {
    await this.guardWrite(id);
    return this.inner.discard(id);
  }

  emptyTrash(): Promise<void> {
    return this.inner.emptyTrash();
  }

  undo(): Promise<string | null> {
    return this.inner.undo();
  }

  async access(path: string): Promise<FsAccess> {
    if (!this.inner.access) {
      throw new FsError('failed', norm(path), 'Permissions are unavailable.');
    }
    const info = await this.inner.access(path);
    if (await this.sandbox.isWritable(path)) return info;
    return {
      ...info,
      owner: info.owner === 'write' ? 'read' : info.owner,
      group: info.group === 'write' ? 'read' : info.group,
      others: info.others === 'write' ? 'read' : info.others,
      mayChange: false,
    };
  }

  async setAccess(path: string, rights: FsRights, inside: boolean): Promise<void> {
    if (!this.inner.setAccess) {
      throw new FsError('protected', norm(path), 'Permissions cannot be changed here.');
    }
    await this.guardWrite(path);
    return this.inner.setAccess(path, rights, inside);
  }

  watch(path: string, listener: () => void): () => void {
    this.watchers.add(listener);
    const stop = this.inner.watch(path, listener);
    return () => {
      this.watchers.delete(listener);
      stop();
    };
  }
}
