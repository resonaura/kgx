/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Word } from '@kgx/desktop/data';
import { atRate, encodeWav, type Speech } from '@kgx/desktop/programs';
import { dataFolders, orNothing, type Env } from '@kgx/yuzu-registry/node';
import { commandOf, run } from './run.js';

const fields = (value: unknown): Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};

/** Reads what `whisper-cli` writes, where every part is a word with its times. */
export function wordsOf(source: string): readonly Word[] {
  const parts = fields(JSON.parse(source)).transcription;
  if (!Array.isArray(parts)) return [];
  return parts.flatMap((part): readonly Word[] => {
    const { text, offsets } = fields(part);
    const { from, to } = fields(offsets);
    if (typeof text !== 'string' || typeof from !== 'number' || typeof to !== 'number') return [];
    const word = text.trim();
    // In brackets it tells of noises: `[MUSIC]`, `(wind)`.
    if (word === '' || /^[[(].*[\])]$/.test(word)) return [];
    return [{ text: word, from: from / 1000, to: Math.max(from, to) / 1000 }];
  });
}

/** The best model of speech on the computer: the largest that knows the language. */
async function modelIn(folders: readonly string[], language: string): Promise<string | null> {
  const order = ['large', 'medium', 'small', 'base', 'tiny'];
  const found: { readonly path: string; readonly size: number }[] = [];
  for (const folder of folders)
    for (const name of (await orNothing(readdir(folder))) ?? []) {
      const size = order.findIndex((one) => name.startsWith(`ggml-${one}`));
      if (size < 0 || !name.endsWith('.bin')) continue;
      // Those that know only English say so in their name.
      if (/\.en[.-]/.test(name) && language !== 'en') continue;
      found.push({ path: join(folder, name), size });
    }
  return found.toSorted((one, other) => one.size - other.size)[0]?.path ?? null;
}

/**
 * Writes down what is said with whisper.cpp, on this computer and nowhere else. There is nothing
 * where it is not installed or has no model.
 */
export async function speechHere(env: Env): Promise<Speech | undefined> {
  const whisper = (await commandOf('whisper-cli', env)) ?? (await commandOf('whisper-cpp', env));
  if (whisper === null) return undefined;
  const own = env.XDG_DATA_HOME || join(env.HOME ?? homedir(), '.local/share');
  const folders = [own, ...dataFolders(env)].flatMap((folder) => [
    join(folder, 'yuzuos/voice/models'),
    join(folder, 'whisper.cpp/models'),
    join(folder, 'whisper.cpp'),
  ]);
  if ((await modelIn(folders, 'en')) === null) return undefined;
  return {
    read: async (sound, locale, signal) => {
      const language = locale.split('-')[0]?.toLowerCase() || 'auto';
      const model = await modelIn(folders, language);
      if (model === null) throw new Error('No model of speech knows this language.');
      const folder = await mkdtemp(join(tmpdir(), 'yuzu-voice-'));
      try {
        const file = join(folder, 'sound.wav');
        await writeFile(file, encodeWav(atRate(sound, 16_000)), { mode: 0o600 });
        await run(
          whisper,
          [
            '--model',
            model,
            '--language',
            language,
            '--file',
            file,
            '--no-prints',
            '--max-len',
            '1',
            '--split-on-word',
            '--output-json',
            '--output-file',
            join(folder, 'words'),
          ],
          { signal },
        );
        return wordsOf(await readFile(join(folder, 'words.json'), 'utf8'));
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
  };
}
