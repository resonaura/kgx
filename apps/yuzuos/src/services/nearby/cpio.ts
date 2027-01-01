/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { type Feed } from './feed.js';

export interface Packed {
  /** With `/` between the folders, and none before the first. */
  readonly name: string;
  readonly folder: boolean;
  readonly size: number;
}

const LAST = 'TRAILER!!!';
/** Eleven digits of eight. */
const LARGEST = 8 ** 11 - 1;
const LONG_NAME = 4096;
const FILE = 0o100644;
const FOLDER = 0o040755;
const KINDS = 0o170000;

const octal = (value: number, digits: number): string => value.toString(8).padStart(digits, '0');

function header({ name, folder, size }: Packed, id: number, time: number): Buffer {
  const path = Buffer.from(`${name}\0`);
  const fields =
    '070707' +
    octal(0, 6) +
    octal(id % 0o1000000, 6) +
    octal(name === LAST ? 0 : folder ? FOLDER : FILE, 6) +
    octal(0, 6) +
    octal(0, 6) +
    octal(1, 6) +
    octal(0, 6) +
    octal(time, 11) +
    octal(path.length, 6) +
    octal(size, 11);
  return Buffer.concat([Buffer.from(fields, 'latin1'), path]);
}

export interface ToPack extends Packed {
  readonly read: () => AsyncIterable<Uint8Array>;
}

/** The archive of the portable form, which carries files from one device of Apple to another. */
export async function* pack(entries: Iterable<ToPack>): AsyncGenerator<Buffer> {
  const time = Math.floor(Date.now() / 1000);
  let id = 0;
  for (const entry of entries) {
    id += 1;
    if (entry.size > LARGEST) throw new RangeError(`${entry.name} is too large for this way`);
    yield header({ ...entry, name: `./${entry.name}` }, id, time);
    if (entry.folder) continue;
    let sent = 0;
    for await (const piece of entry.read()) {
      sent += piece.length;
      // A file that grows meanwhile would shift all that comes after it.
      if (sent > entry.size) break;
      yield Buffer.from(piece);
    }
    if (sent !== entry.size) throw new Error(`${entry.name} has changed while it was sent`);
  }
  yield header({ name: LAST, folder: false, size: 0 }, 0, 0);
}

interface Head extends Packed {
  readonly pad: number;
  readonly link: boolean;
}

const roundUp = (value: number): number => (4 - (value % 4)) % 4;

async function readHead(feed: Feed): Promise<Head> {
  const magic = (await feed.take(6)).toString('latin1');
  const parse = (text: string, base: number): number => {
    const value = Number.parseInt(text, base);
    if (!/^[\da-f]+$/i.test(text) || !Number.isSafeInteger(value))
      throw new Error('A broken archive');
    return value;
  };
  let mode: number;
  let size: number;
  let long: number;
  let pad = 0;
  let after = 0;
  if (magic === '070707') {
    const text = (await feed.take(70)).toString('latin1');
    mode = parse(text.slice(12, 18), 8);
    long = parse(text.slice(53, 59), 8);
    size = parse(text.slice(59, 70), 8);
  } else if (magic === '070701' || magic === '070702') {
    const text = (await feed.take(104)).toString('latin1');
    const field = (index: number): number => parse(text.slice(index * 8, index * 8 + 8), 16);
    mode = field(1);
    size = field(6);
    long = field(11);
    after = roundUp(110 + long);
    pad = roundUp(size);
  } else throw new Error('This is no archive of files');
  if (long < 1 || long > LONG_NAME) throw new Error('A name is too long');
  const name = (await feed.take(long)).subarray(0, long - 1).toString('utf8');
  await feed.take(after);
  const kind = mode & KINDS;
  return {
    name,
    size,
    pad,
    folder: kind === (FOLDER & KINDS),
    link: name !== LAST && kind !== (FOLDER & KINDS) && kind !== (FILE & KINDS),
  };
}

/** Where it may go below the folder that takes it, or nothing for one that leads out of it. */
export function insidePath(name: string): readonly string[] | null {
  const parts = name.split('/').filter((part) => part !== '' && part !== '.');
  if (parts.length === 0 || parts.some((part) => part === '..' || /[\0\\]/.test(part))) return null;
  return parts;
}

/**
 * Takes the archive apart. `take` gets every file and folder in it. Links and devices are left out:
 * nobody who sends a picture needs them.
 */
export async function unpack(
  feed: Feed,
  take: (path: readonly string[], entry: Packed, bytes: AsyncIterable<Buffer>) => Promise<void>,
): Promise<void> {
  for (;;) {
    const entry = await readHead(feed);
    if (entry.name === LAST) return;
    const bytes = feed.pass(entry.size);
    const path = insidePath(entry.name);
    if (path !== null && !entry.link) await take(path, entry, bytes);
    for await (const _ of bytes);
    await feed.take(entry.pad);
  }
}
