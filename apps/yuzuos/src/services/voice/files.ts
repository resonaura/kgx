/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Sound, SoundFiles } from '@kgx/desktop/programs';
import { orNothing } from '@kgx/yuzu-registry/node';
import { run } from './run.js';

/** The sounds of recordings as WAV files, which any other program can open too. */
export function soundsIn(
  folder: string,
  first: (id: string) => Uint8Array | null = () => null,
): SoundFiles {
  const pathOf = (id: string): string => {
    if (!/^[\w-]+$/.test(id)) throw new Error('A recording has no such name.');
    return join(folder, `${id}.wav`);
  };
  return {
    read: async (id) => (await orNothing(readFile(pathOf(id)))) ?? first(id),
    write: async (id, bytes) => {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      const path = pathOf(id);
      // What was there stays until all of the new is.
      await writeFile(`${path}.new`, bytes, { mode: 0o600 });
      await rename(`${path}.new`, path);
    },
    remove: (id) => rm(pathOf(id), { force: true }),
  };
}

const bytesOf = ({ samples }: Sound): Uint8Array =>
  new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);

/** Makes an M4A with `ffmpeg`. */
export async function m4aHere(ffmpeg: string, sound: Sound, title: string): Promise<Uint8Array> {
  const folder = await mkdtemp(join(tmpdir(), 'yuzu-voice-'));
  try {
    const out = join(folder, 'sound.m4a');
    const input = ['-f', 's16le', '-ar', String(sound.rate), '-ac', '1', '-i', 'pipe:0'];
    const code = ['-c:a', 'aac', '-b:a', '128k', '-metadata', `title=${title}`];
    await run(ffmpeg, ['-v', 'error', ...input, ...code, '-movflags', '+faststart', out], {
      input: bytesOf(sound),
    });
    return await readFile(out);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Reads the sound of any file that `ffmpeg` knows, also of a film. */
export async function decodeHere(ffmpeg: string, path: string, rate: number): Promise<Sound> {
  const out = await run(ffmpeg, [
    '-v',
    'error',
    '-i',
    path,
    '-vn',
    '-ac',
    '1',
    '-ar',
    String(rate),
    '-f',
    's16le',
    'pipe:1',
  ]);
  const samples = new Int16Array(Math.floor(out.length / 2));
  for (let at = 0; at < samples.length; at += 1) samples[at] = out.readInt16LE(at * 2);
  return { rate, samples };
}

/** Decodes in-memory audio bytes (e.g. `.m4a` pulled from iCloud Drive) via `ffmpeg`. */
export async function decodeBytesHere(
  ffmpeg: string,
  bytes: Uint8Array,
  name: string,
  rate: number,
): Promise<Sound> {
  const folder = await mkdtemp(join(tmpdir(), 'yuzu-voice-dec-'));
  try {
    const ext = /(\.[a-z0-9]{2,5})$/i.exec(name)?.[1] ?? '.m4a';
    const file = join(folder, `in${ext}`);
    await writeFile(file, bytes, { mode: 0o600 });
    return await decodeHere(ffmpeg, file, rate);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
