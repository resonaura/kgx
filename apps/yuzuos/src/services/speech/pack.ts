/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { createReadStream, watch } from 'node:fs';
import { mkdir, open, rename, rm, stat, statfs } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  createValue,
  PACK,
  PACK_FILES,
  type PackFile,
  type PackState,
  type VoicePack,
} from '@kgx/desktop';

/** What the files need beside themselves while they come. */
const SPARE = 200 * 1024 * 1024;
const TOLD_MS = 200;

class PackError extends Error {
  constructor(
    readonly reason: 'network' | 'room' | 'broken',
    message: string,
  ) {
    super(message);
  }
}

export interface PackOptions {
  readonly folder: string;
  readonly report: (error: unknown) => void;
  readonly files?: readonly PackFile[];
  readonly from?: string;
  readonly fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

const sizeOf = (path: string): Promise<number> =>
  stat(path).then(
    ({ size }) => size,
    () => -1,
  );

/**
 * The files of the voice in a folder of the person. A file has its own name only when it came whole
 * and is what it should be, so that what is there can be trusted by its size.
 */
export async function openPack({
  folder,
  report,
  files = PACK_FILES,
  from = PACK.from,
  fetch: get = fetch,
}: PackOptions): Promise<VoicePack> {
  const value = createValue<PackState>({ kind: 'absent' });
  let coming: AbortController | undefined;

  const missing = async (): Promise<readonly PackFile[]> => {
    const sizes = await Promise.all(files.map(({ path }) => sizeOf(join(folder, path))));
    return files.filter(({ bytes }, at) => sizes[at] !== bytes);
  };
  /** Another program may have brought them, or thrown them away. */
  const look = async (): Promise<void> => {
    const kind = (await missing()).length === 0 ? 'here' : 'absent';
    if (coming) return;
    value.set((was) =>
      was.kind === kind || (was.kind === 'failed' && kind === 'absent') ? was : { kind },
    );
  };

  const bring = async (
    { path, bytes, sha256 }: PackFile,
    signal: AbortSignal,
    told: (got: number) => void,
  ): Promise<void> => {
    const whole = join(folder, path);
    const part = `${whole}.part`;
    await mkdir(dirname(whole), { recursive: true });
    const had = await sizeOf(part);
    const asked = had > 0 && had < bytes ? had : 0;
    const answer = await get(`${from}${path}`, {
      signal,
      ...(asked > 0 ? { headers: { range: `bytes=${asked}-` } } : {}),
    });
    if (!answer.ok || !answer.body) throw new PackError('network', `${path}: ${answer.status}`);
    // Without 206 it begins from the start again.
    let got = answer.status === 206 ? asked : 0;
    const hash = createHash('sha256');
    if (got > 0) for await (const chunk of createReadStream(part)) hash.update(chunk);
    const file = await open(part, got > 0 ? 'a' : 'w');
    try {
      told(got);
      for await (const chunk of answer.body) {
        got += chunk.length;
        if (got > bytes) break;
        hash.update(chunk);
        await file.write(chunk);
        told(got);
      }
    } finally {
      await file.close();
    }
    if (got < bytes) throw new PackError('network', `${path} came only in part.`);
    if (got > bytes || hash.digest('hex') !== sha256) {
      await rm(part, { force: true });
      throw new PackError('broken', `${path} is not what it should be.`);
    }
    await rename(part, whole);
  };

  const all = async (signal: AbortSignal): Promise<void> => {
    await mkdir(folder, { recursive: true });
    const wanted = await missing();
    const need = wanted.reduce((sum, { bytes }) => sum + bytes, 0);
    const { bavail, bsize } = await statfs(folder);
    if (need > 0 && bavail * bsize < need + SPARE) throw new PackError('room', 'The disk is full.');
    const total = files.reduce((sum, { bytes }) => sum + bytes, 0);
    let done = total - need;
    let last = 0;
    for (const file of wanted) {
      await bring(file, signal, (got) => {
        const now = Date.now();
        if (now - last < TOLD_MS || signal.aborted) return;
        last = now;
        value.set(() => ({ kind: 'getting', got: (done + got) / total }));
      });
      done += file.bytes;
    }
  };

  await mkdir(folder, { recursive: true });
  await look();
  let soon: ReturnType<typeof setTimeout> | undefined;
  const watcher = watch(folder, { recursive: true, persistent: false }, () => {
    clearTimeout(soon);
    soon = setTimeout(() => void look().catch(report), TOLD_MS);
    soon.unref();
  });
  watcher.on('error', report);

  return {
    state: value.state,
    subscribe: value.subscribe,
    get: () => {
      if (coming || value.state().kind === 'here') return;
      const mine = new AbortController();
      coming = mine;
      value.set(() => ({ kind: 'getting', got: 0 }));
      all(mine.signal).then(
        () => {
          coming = undefined;
          void look().catch(report);
        },
        (error: unknown) => {
          coming = undefined;
          if (mine.signal.aborted) return value.set(() => ({ kind: 'absent' }));
          report(error);
          const reason = error instanceof PackError ? error.reason : 'network';
          value.set(() => ({ kind: 'failed', reason }));
        },
      );
    },
    cancel: () => coming?.abort(),
    remove: () => {
      coming?.abort();
      const names = files.flatMap(({ path }) => [path, `${path}.part`]);
      Promise.all(names.map((name) => rm(join(folder, name), { force: true })))
        .then(look)
        .catch(report);
    },
  };
}
