/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { lstat, open, rm } from 'node:fs/promises';
import type { ImageWish, StorageWatch } from '@kgx/desktop';
import { fields, text } from '../bus.js';
import type { Blocks } from './blocks.js';

const isFile = (path: string): Promise<boolean> =>
  lstat(path).then(
    (about) => about.isFile(),
    () => false,
  );

/** Lets an image act as a disk, and says which block device it is then. */
export async function attachImage(blocks: Blocks, path: string): Promise<string> {
  if (!(await isFile(path)))
    throw new Error('This file is not a disk image that can be opened here.');
  return blocks.attach(path);
}

/** Makes an image and opens it. The file takes only the room that its files need. */
export async function makeImage(
  blocks: Blocks,
  { name, format, bytes, path, from, password }: ImageWish,
  { tell, signal }: StorageWatch,
): Promise<void> {
  tell({ text: { text: 'Making the image “{name}”', values: { name } } });
  // The person was asked whether it may be replaced. One that is open as a disk stays.
  const objects = Object.values(await blocks.objects());
  const held = objects.some((faces) => {
    const bytesOf = fields(fields(faces)['org.freedesktop.UDisks2.Loop']).BackingFile;
    return (
      Array.isArray(bytesOf) &&
      Buffer.from(bytesOf.filter((one) => typeof one === 'number' && one !== 0)).toString() === path
    );
  });
  if (held) throw new Error('This disk is in use. Close the programs that have its files open.');
  if (await isFile(path)) await rm(path);
  const file = await open(path, 'wx', 0o600);
  try {
    await file.truncate(bytes);
  } finally {
    await file.close();
  }
  let block: string | undefined;
  try {
    block = await blocks.attach(path);
    const secret = password === undefined ? {} : { password };
    await blocks.erase(block, { name, format, ...secret }, false);
    signal.throwIfAborted();
    // What was just made behind a lock is still open, but where, only the service knows.
    const now = Object.entries(await blocks.objects());
    const clear = now.find(
      ([, faces]) =>
        text(fields(fields(faces)['org.freedesktop.UDisks2.Block']).CryptoBackingDevice) === block,
    )?.[0];
    const place = { block, bytes, ...(clear === undefined ? {} : { clear }) };
    const at = await blocks.mount(place, password, password !== undefined && clear === undefined);
    if (from !== undefined) {
      tell({ text: { text: 'Copying the files of “{name}”', values: { name } } });
      await blocks.copy(from, at, signal);
    }
  } catch (error) {
    if (block !== undefined) await discard(blocks, block);
    await rm(path, { force: true });
    throw error;
  }
}

/** Closes what was half made. It goes away with its file, so nothing in it is lost. */
async function discard(blocks: Blocks, block: string): Promise<void> {
  try {
    const found = Object.entries(await blocks.objects()).find(
      ([, faces]) =>
        text(fields(fields(faces)['org.freedesktop.UDisks2.Block']).CryptoBackingDevice) === block,
    );
    await blocks.close({ block, bytes: 0, ...(found ? { clear: found[0] } : {}) });
    await blocks.detach(block);
  } catch (error) {
    // The file goes in any case, and the disk of it with the next start of the computer.
    console.error(`Storage: ${String(error)}`);
  }
}
