/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FsError, type FsEntry, type FsService } from '@kgx/yuzu-host';

/** All files below a folder. Links are not followed, so nothing is met twice. */
export async function* filesIn(
  fs: FsService,
  folder: string,
  signal?: AbortSignal,
): AsyncGenerator<FsEntry> {
  signal?.throwIfAborted();
  for (const entry of await fs.list(folder)) {
    if (entry.kind === 'file') yield entry;
    else if (!entry.link) yield* filesIn(fs, entry.path, signal);
  }
}

export async function sizeOf(fs: FsService, folder: string, signal?: AbortSignal): Promise<number> {
  let sum = 0;
  for await (const { size = 0 } of filesIn(fs, folder, signal)) sum += size;
  return sum;
}

/** Removes all that is in a folder, for good. */
export async function empty(fs: FsService, folder: string): Promise<void> {
  if ((await fs.stat(folder)) === null) return;
  for (const { path } of await fs.list(folder)) await fs.remove(path);
}

/** Removes a folder; one that belongs to the image of the page stays, but empty. */
export async function drop(fs: FsService, folder: string): Promise<void> {
  await empty(fs, folder);
  if ((await fs.stat(folder)) === null) return;
  await fs.remove(folder).catch((error: unknown) => {
    if (!(error instanceof FsError) || error.code !== 'protected') throw error;
  });
}

export async function copyInto(
  fs: FsService,
  from: string,
  to: string,
  signal: AbortSignal,
  onDone?: (share: number) => void,
): Promise<void> {
  const entries = await fs.list(from);
  for (const [at, { path, name }] of entries.entries()) {
    signal.throwIfAborted();
    await fs.copy(path, `${to}/${name}`);
    onDone?.((at + 1) / entries.length);
  }
}
