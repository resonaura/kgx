/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Tiles, letters and pictures of maps on the disk. A browser keeps them by itself; here this does,
 * so a place that was seen comes at once, and also without the net.
 */
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const DAY = 24 * 3600_000;
/** An address with the date of its map in it always gives the same. */
const LASTING = /\/\d{8}_\d+[^/]*\/|\/fonts\/|\/sprites?\//;
const OLD = { lasting: 60 * DAY, other: 7 * DAY, index: DAY } as const;
const MOST_BYTES = 300 * 1024 * 1024;
const TIDY_AFTER = 400;

const folder = (): string =>
  join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'kgx/maps');

const oldAfter = (url: string): number =>
  LASTING.test(url) ? OLD.lasting : /\.json$|\/planet$/.test(url) ? OLD.index : OLD.other;

let written = 0;
let making: Promise<unknown> | undefined;

/** Lets go of what was not looked at for the longest, once there is too much. */
export async function tidy(place = folder(), most = MOST_BYTES): Promise<void> {
  const files = await Promise.all(
    (await readdir(place)).map(async (name) => {
      const path = join(place, name);
      const { size, mtimeMs } = await stat(path);
      return { path, size, mtimeMs };
    }),
  );
  let all = files.reduce((sum, { size }) => sum + size, 0);
  if (all <= most) return;
  for (const { path, size } of files.toSorted((a, b) => a.mtimeMs - b.mtimeMs)) {
    if (all <= most * 0.8) return;
    await rm(path, { force: true });
    all -= size;
  }
}

async function keep(path: string, bytes: Uint8Array): Promise<void> {
  making ??= mkdir(folder(), { recursive: true });
  await making;
  const beside = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}`;
  await writeFile(beside, bytes);
  await rename(beside, path);
  written += 1;
  if (written % TIDY_AFTER === 0) await tidy();
}

const answer = (bytes: Uint8Array<ArrayBuffer>): Response => new Response(bytes, { status: 200 });
/** The disk may be full or not ours: the map is shown all the same. */
const without = (): undefined => undefined;

/** The build puts this in the place of `fetch`, so the true one is named in full here. */
export async function keptFetch(input: RequestInfo | URL, how?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : new Request(input, how);
  if (request.method !== 'GET' || !request.url.startsWith('https:'))
    return globalThis.fetch(request);
  const path = join(folder(), createHash('sha256').update(request.url).digest('hex').slice(0, 40));
  const old = oldAfter(request.url);
  const found = await stat(path).catch(without);
  const read = async (): Promise<Response | undefined> => {
    const bytes = await readFile(path).catch(without);
    return bytes && answer(new Uint8Array(bytes));
  };
  if (found && Date.now() - found.birthtimeMs < old) {
    const kept = await read();
    if (kept) {
      utimes(path, new Date(), new Date()).catch(without);
      return kept;
    }
  }
  request.signal.throwIfAborted();
  try {
    const response = await globalThis.fetch(request);
    if (!response.ok) return response;
    const bytes = new Uint8Array(await response.arrayBuffer());
    keep(path, bytes).catch(without);
    return answer(bytes);
  } catch (error) {
    if (request.signal.aborted) throw error;
    const kept = found && (await read());
    if (kept) return kept;
    throw error;
  }
}
