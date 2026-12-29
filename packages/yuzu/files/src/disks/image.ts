/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FORMATS, type DiskFormat } from '@kgx/desktop';
import type { FsService } from '@kgx/yuzu-host';
import { hide, reveal } from './model.js';
import { filesIn } from './walk.js';

/** An image of the page is a line about it, a line about each file, and then the files. */
const FIRST = 'YUZUIMAGE1';
export interface ImageHead {
  readonly name: string;
  readonly format: DiskFormat;
  readonly bytes: number;
  readonly secret: boolean;
}
export interface ImageFile {
  readonly path: string;
  readonly data: Uint8Array;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const join = (parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
};
const lineIn = (bytes: Uint8Array, from: number): readonly [text: string, next: number] => {
  const end = bytes.indexOf(10, from);
  if (end < 0) throw new Error('This image is damaged.');
  return [decoder.decode(bytes.subarray(from, end)), end + 1];
};
const record = (text: string): Readonly<Record<string, unknown>> => {
  const value: unknown = JSON.parse(text);
  if (typeof value !== 'object' || value === null) throw new Error('This image is damaged.');
  return Object.fromEntries(Object.entries(value));
};

export async function packImage(
  head: Omit<ImageHead, 'secret'>,
  files: readonly ImageFile[],
  password?: string,
): Promise<Uint8Array> {
  const list = files.map(({ path, data }) => ({ path, size: data.length }));
  const body = join([
    encoder.encode(`${JSON.stringify({ list })}\n`),
    ...files.map(({ data }) => data),
  ]);
  const about: ImageHead = { ...head, secret: password !== undefined };
  return join([
    encoder.encode(`${FIRST}\n${JSON.stringify(about)}\n`),
    password === undefined ? body : await hide(body, password),
  ]);
}

export function headOf(bytes: Uint8Array): readonly [head: ImageHead, next: number] {
  if (decoder.decode(bytes.subarray(0, FIRST.length)) !== FIRST)
    throw new Error('This file is not a disk image that can be opened here.');
  const [, start] = lineIn(bytes, 0);
  const [line, next] = lineIn(bytes, start);
  const { name, format, bytes: size, secret } = record(line);
  const known = FORMATS.find((one) => one === format);
  if (typeof name !== 'string' || known === undefined || typeof size !== 'number')
    throw new Error('This image is damaged.');
  return [{ name, format: known, bytes: size, secret: secret === true }, next];
}

/** The path of a file stays within the image, whatever the image says. */
const isInside = (path: string): boolean =>
  path !== '' && path.split('/').every((name) => !['', '.', '..'].includes(name));

export async function unpackImage(
  bytes: Uint8Array,
  password?: string,
): Promise<readonly ImageFile[]> {
  const [{ secret }, start] = headOf(bytes);
  let body: Uint8Array | undefined = bytes.slice(start);
  if (secret) {
    if (password === undefined) throw new Error('This disk opens only with a password.');
    body = await reveal(bytes.slice(start), password);
    if (!body) throw new Error('This is not the password of the disk.');
  }
  const [line, next] = lineIn(body, 0);
  const { list } = record(line);
  if (!Array.isArray(list)) throw new Error('This image is damaged.');
  let at = next;
  const files: ImageFile[] = [];
  for (const one of list) {
    const { path, size } = record(JSON.stringify(one));
    if (typeof path !== 'string' || typeof size !== 'number' || size < 0 || !isInside(path))
      throw new Error('This image is damaged.');
    if (at + size > body.length) throw new Error('This image is damaged.');
    files.push({ path, data: body.slice(at, at + size) });
    at += size;
  }
  return files;
}

export async function filesOf(
  fs: FsService,
  folder: string,
  signal?: AbortSignal,
): Promise<readonly ImageFile[]> {
  const files: ImageFile[] = [];
  for await (const { path } of filesIn(fs, folder, signal))
    files.push({ path: path.slice(folder.length + 1), data: await fs.read(path) });
  return files;
}
export async function putFiles(
  fs: FsService,
  folder: string,
  files: readonly ImageFile[],
): Promise<void> {
  await fs.makeFolder(folder);
  for (const { path, data } of files) {
    const slash = path.lastIndexOf('/');
    if (slash > 0) await fs.makeFolder(`${folder}/${path.slice(0, slash)}`);
    await fs.write(`${folder}/${path}`, data);
  }
}
