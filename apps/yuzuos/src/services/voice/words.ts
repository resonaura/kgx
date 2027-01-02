/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { access, constants, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { cpus, homedir, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { WhisperModelId, WhisperWishes } from '@kgx/desktop';
import type { Word } from '@kgx/desktop/data';
import { atRate, encodeWav, type Speech } from '@kgx/desktop/programs';
import { dataFolders, orNothing, type Env } from '@kgx/yuzu-registry/node';
import { commandOf, run } from './run.js';

const DEFAULT_WHISPER: WhisperWishes = {
  enabled: true,
  model: 'base',
  language: 'auto',
  priority: 'eco',
  pauseOnBattery: true,
};

const MODEL_URLS: Readonly<Record<WhisperModelId, string>> = {
  tiny: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin',
  base: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin',
  small: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin',
};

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

async function executable(path: string): Promise<string | null> {
  return access(path, constants.X_OK).then(
    () => path,
    () => null,
  );
}

/** Locates `whisper-cli` / `whisper-cpp` in PATH and YuzuOS local binary folders. */
async function findWhisperBinary(env: Env): Promise<string | null> {
  const home = env.HOME ?? homedir();
  const data = env.XDG_DATA_HOME || join(home, '.local/share');
  const candidates = [
    join(data, 'yuzuos/bin/whisper-cli'),
    join(home, '.local/bin/whisper-cli'),
    '/usr/local/bin/whisper-cli',
    '/usr/bin/whisper-cli',
  ];
  for (const path of candidates) {
    const found = await executable(path);
    if (found) return found;
  }
  return (await commandOf('whisper-cli', env)) ?? (await commandOf('whisper-cpp', env));
}

async function isOnBattery(): Promise<boolean> {
  if (process.platform !== 'linux') return false;
  try {
    const supplies = await readdir('/sys/class/power_supply');
    for (const name of supplies) {
      if (!name.startsWith('BAT')) continue;
      const status = (await readFile(`/sys/class/power_supply/${name}/status`, 'utf8')).trim();
      if (status === 'Discharging') return true;
    }
  } catch {
    // Desktop or unreadable sysfs: treat as AC powered.
  }
  return false;
}

/** Waits politely when foreground CPU load is high so background Whisper never causes stutter. */
async function yieldIfSystemBusy(signal: AbortSignal): Promise<void> {
  const coreCount = Math.max(1, cpus().length);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    signal.throwIfAborted();
    const [load1 = 0] = loadavg();
    if (load1 <= coreCount * 0.72) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, 3000);
      const onAbort = (): void => {
        clearTimeout(timer);
        reject(new Error('Stopped.'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }
}

const downloads = new Map<string, Promise<string>>();

async function ensureModel(
  folders: readonly string[],
  modelDir: string,
  wanted: WhisperModelId,
  language: string,
  signal: AbortSignal,
): Promise<string> {
  const exact = `ggml-${wanted}.bin`;
  for (const folder of folders) {
    const found = await access(join(folder, exact), constants.R_OK).then(
      () => join(folder, exact),
      () => null,
    );
    if (found) return found;
  }
  // Check any existing multilingual GGML model before hitting the network.
  const order = [wanted, 'base', 'tiny', 'small', 'medium', 'large'];
  for (const tier of order) {
    for (const folder of folders) {
      for (const name of (await orNothing(readdir(folder))) ?? []) {
        if (!name.startsWith(`ggml-${tier}`) || !name.endsWith('.bin')) continue;
        if (/\.en[.-]/.test(name) && language !== 'en') continue;
        return join(folder, name);
      }
    }
  }
  // Download the configured model once into `~/.local/share/yuzuos/voice/models/` atomically.
  const dest = join(modelDir, exact);
  let pending = downloads.get(dest);
  if (!pending) {
    pending = (async () => {
      await mkdir(dirname(dest), { recursive: true, mode: 0o700 });
      const part = `${dest}.part`;
      const res = await fetch(MODEL_URLS[wanted], { signal: AbortSignal.timeout(180_000) });
      if (!res.ok) throw new Error(`Downloading Whisper ${wanted} model failed (${res.status}).`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      await writeFile(part, bytes, { mode: 0o600 });
      await rename(part, dest);
      return dest;
    })().finally(() => {
      downloads.delete(dest);
    });
    downloads.set(dest, pending);
  }
  signal.throwIfAborted();
  return pending;
}

function threadBudget(priority: WhisperWishes['priority'], background: boolean): number {
  const cores = Math.max(1, cpus().length);
  if (background || priority === 'eco') return Math.max(1, Math.min(2, Math.floor(cores / 2)));
  if (priority === 'balanced') return Math.max(2, Math.min(4, Math.floor(cores / 2)));
  return Math.max(2, Math.min(6, cores - 1));
}

function niceLevel(priority: WhisperWishes['priority'], background: boolean): number {
  if (background || priority === 'eco') return 19;
  if (priority === 'balanced') return 15;
  return 5;
}

/**
 * Local, resource-friendly background Whisper (`whisper.cpp`) transcription engine.
 * - Serializes work (`concurrency = 1`) so multiple memos never saturate CPU/RAM.
 * - Runs at low CPU (`nice -n 19`) and idle disk I/O (`ionice -c 3`) priority.
 * - Yields automatically under foreground CPU load or on battery when configured.
 * - Auto-downloads the user's chosen Whisper GGML model once on demand.
 */
export async function speechHere(
  env: Env,
  readSettings: () => WhisperWishes = () => DEFAULT_WHISPER,
): Promise<Speech | undefined> {
  const [whisper, niceBin, ioniceBin] = await Promise.all([
    findWhisperBinary(env),
    commandOf('nice', env),
    commandOf('ionice', env),
  ]);
  if (whisper === null) return undefined;
  const own = env.XDG_DATA_HOME || join(env.HOME ?? homedir(), '.local/share');
  const modelDir = join(own, 'yuzuos/voice/models');
  const folders = [own, ...dataFolders(env)].flatMap((folder) => [
    join(folder, 'yuzuos/voice/models'),
    join(folder, 'whisper.cpp/models'),
    join(folder, 'whisper.cpp'),
  ]);
  // Single-flight FIFO serialization so background Whisper never runs two engines concurrently.
  let queue: Promise<void> = Promise.resolve();

  return {
    autoTranscribe: () => readSettings().enabled,
    read: (sound, locale, signal, options) => {
      const runJob = async (): Promise<readonly Word[]> => {
        signal.throwIfAborted();
        const cfg = readSettings();
        const background = options?.background === true;
        if (background) {
          if (!cfg.enabled) return [];
          if (cfg.pauseOnBattery && (await isOnBattery())) return [];
          await yieldIfSystemBusy(signal);
        }
        const preferredLang =
          cfg.language && cfg.language !== 'auto'
            ? cfg.language
            : locale.split('-')[0]?.toLowerCase() || 'auto';
        const langArg = cfg.language === 'auto' ? 'auto' : preferredLang;
        const model = await ensureModel(folders, modelDir, cfg.model, langArg, signal);
        const folder = await mkdtemp(join(tmpdir(), 'yuzu-voice-'));
        try {
          const file = join(folder, 'sound.wav');
          await writeFile(file, encodeWav(atRate(sound, 16_000)), { mode: 0o600 });
          const threads = threadBudget(cfg.priority, background);
          const nice = niceLevel(cfg.priority, background);
          const whisperArgs = [
            '--model',
            model,
            '--language',
            langArg,
            '--threads',
            String(threads),
            '--file',
            file,
            '--no-prints',
            '--max-len',
            '1',
            '--split-on-word',
            '--output-json',
            '--output-file',
            join(folder, 'words'),
          ];
          // Wrap with `ionice -c 3` (idle I/O) and `nice -n <level>` so foreground UI stays silky smooth.
          let cmd = whisper;
          let args = whisperArgs;
          if (niceBin) {
            args = ['-n', String(nice), cmd, ...args];
            cmd = niceBin;
          }
          if (ioniceBin && (background || cfg.priority === 'eco')) {
            args = ['-c', '3', cmd, ...args];
            cmd = ioniceBin;
          }
          await run(cmd, args, { signal });
          return wordsOf(await readFile(join(folder, 'words.json'), 'utf8'));
        } finally {
          await rm(folder, { recursive: true, force: true });
        }
      };

      const task = queue.then(runJob, runJob);
      queue = task.then(
        () => undefined,
        () => undefined,
      );
      return task;
    },
  };
}
