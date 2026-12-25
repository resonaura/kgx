/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  open,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { parseEntry } from '../entry.js';
import { quoted, type Program } from '../program.js';
import { isWithin, linksIn, localeOf, orNothing, type Env } from './folders.js';

const run = promisify(execFile);
const NAME = /\.appimage$/i;
/** A name leads to another at most so many times. */
const MOST_LINKS = 4;

export const isImage = (name: string): boolean => NAME.test(name);

/**
 * Where the disk inside begins: right after the program that mounts it, which is as long as its
 * headers say. None for what is no AppImage of the second type.
 */
export async function diskAt(path: string): Promise<number | undefined> {
  const file = await open(path, 'r');
  try {
    const head = Buffer.alloc(64);
    const { bytesRead } = await file.read(head, 0, 64, 0);
    if (bytesRead < 64 || head.toString('latin1', 0, 4) !== '\x7fELF') return undefined;
    if (head.toString('latin1', 8, 11) !== 'AI\x02') return undefined;
    const wide = head[4] === 2;
    const [start, each, count] = wide
      ? [Number(head.readBigUInt64LE(0x28)), head.readUInt16LE(0x3a), head.readUInt16LE(0x3c)]
      : [head.readUInt32LE(0x20), head.readUInt16LE(0x2e), head.readUInt16LE(0x30)];
    return start + each * count;
  } finally {
    await file.close();
  }
}

/** Takes the entry and the icon out. The image itself is not run: nobody has allowed it yet. */
async function takeOut(path: string, offset: number, to: string): Promise<void> {
  const take = (names: readonly string[]): Promise<unknown> =>
    run(
      'unsquashfs',
      [
        '-no-progress',
        '-no-xattrs',
        '-force',
        '-offset',
        String(offset),
        '-dest',
        to,
        path,
        ...names,
      ],
      { timeout: 15_000 },
    );
  await take(['*.desktop', '.DirIcon', '*.png', '*.svg']);
  // At the top there is often only a link to the icon among those of the theme.
  for (let count = 0; count < MOST_LINKS; count += 1) {
    const missing: string[] = [];
    for await (const at of linksIn(to)) {
      const target = join(dirname(at), await readlink(at));
      if (isWithin(to, target) && !(await orNothing(stat(target))))
        missing.push(relative(to, target));
    }
    if (missing.length === 0) return;
    await take(missing);
  }
}

export interface ImageOptions {
  readonly env: Env;
  readonly cache: string;
  readonly report: (message: string) => void;
}

/** An AppImage as a program. Without the tool that looks inside it has only the name of its file. */
export async function readImage(
  path: string,
  { env, cache, report }: ImageOptions,
): Promise<Omit<Program, 'removable'>> {
  const about = await stat(path);
  const offset = await diskAt(path);
  if (offset === undefined) throw new Error(`${basename(path)} is no AppImage.`);
  const key = `${path}\n${about.mtimeMs}\n${about.size}`;
  const folder = join(cache, 'images', createHash('sha256').update(key).digest('hex').slice(0, 32));
  const done = join(folder, 'done');
  const inside = join(folder, 'inside');
  if (!(await orNothing(stat(done)))) {
    await rm(folder, { recursive: true, force: true });
    await mkdir(folder, { recursive: true });
    try {
      await takeOut(path, offset, inside);
      await writeFile(done, '');
    } catch (error) {
      const missing = error instanceof Error && 'code' in error && error.code === 'ENOENT';
      report(
        missing
          ? 'There is no `unsquashfs`, so AppImages have no icons.'
          : `${path}: ${String(error)}`,
      );
    }
  }
  const files = (await orNothing(readdir(inside))) ?? [];
  const file = files.find((name) => name.endsWith('.desktop'));
  const text = file && (await readFile(join(inside, file), 'utf8').catch(() => undefined));
  const stem = basename(path).replace(NAME, '');
  const id = file?.slice(0, -'.desktop'.length) ?? stem.replace(/[^\w.-]+/g, '-');
  const entry = text ? parseEntry(text, id, { path, locale: localeOf(env) }) : null;
  // Its own command is about the inside; the codes at its end say what it takes.
  const code = /%[fFuU]/.exec(entry?.exec ?? '')?.[0] ?? '%F';
  const wanted = entry?.icon;
  const pictures = [`${wanted}.svg`, `${wanted}.png`, '.DirIcon'].filter((name) =>
    files.includes(name),
  );
  let icon: string | undefined;
  for (const name of pictures) {
    const real = await realpath(join(inside, name)).catch(() => undefined);
    if (real !== undefined && isWithin(await realpath(inside), real)) icon ??= real;
  }
  return {
    id,
    name: entry?.name ?? stem,
    keywords: entry?.keywords ?? [],
    categories: entry?.categories ?? [],
    types: entry?.types ?? [],
    ...(entry?.windowClass === undefined ? {} : { windowClass: entry.windowClass }),
    ...(icon === undefined ? {} : { icon }),
    terminal: entry?.terminal ?? false,
    exec: `${quoted(path)} ${code}`,
    path,
    origin: 'image',
    modified: about.mtimeMs,
    size: about.size,
  };
}
