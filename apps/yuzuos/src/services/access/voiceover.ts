/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cueFile, VoiceOverStore, type CuePort, type VoiceOverPort } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import type { Compositor } from '@kgx/spaces';
import type { Env } from '@kgx/yuzu-registry/node';
import { cacheFolder, voiceoverFile } from '../../apps/folders.js';
import { AtspiPrograms } from './programs.js';
import { soundOf } from '../sound.js';
import { speechOn } from '../speech/dispatcher.js';
import { openShared } from '../store.js';
import { commandOf, run, spawn, type Spawn } from '../voice/run.js';

type Report = (error: unknown) => void;

/** The short sounds by the player of PipeWire; undefined where there is none. */
export async function cuesOn(
  env: Env,
  report: Report,
  start: Spawn = spawn,
): Promise<CuePort | undefined> {
  const player = await commandOf('pw-play', env);
  if (player === null) return undefined;
  const pactl = await commandOf('pactl', env);
  const folder = join(cacheFolder(env), 'cues');
  /** Each sound is made once for each place, of which there are few enough to keep. */
  const made = new Map<string, Promise<string>>();
  const fileOf = (cue: Parameters<CuePort['play']>[0], pan: number): Promise<string> => {
    const place = Math.round(pan * 10) / 10;
    const path = join(folder, `${cue}${place}.wav`);
    const known = made.get(path);
    if (known) return known;
    const making = access(path).then(
      () => path,
      async () => {
        await mkdir(folder, { recursive: true, mode: 0o700 });
        await writeFile(path, cueFile(cue, place));
        return path;
      },
    );
    made.set(path, making);
    // It is tried again the next time.
    making.catch(() => made.delete(path));
    return making;
  };
  return {
    play: (cue, { pan, output }) => {
      fileOf(cue, pan)
        .then((path) => run(player, [...(output ? ['--target', output] : []), path], { start }))
        .catch(report);
    },
    ...(pactl === null
      ? {}
      : {
          outputs: async () => {
            const told = await run(pactl, ['-f', 'json', 'list', 'sinks'], { start });
            return soundOf(told.toString(), '').outputs.map(({ id, name }) => ({ id, name }));
          },
        }),
  };
}

/** What the shell and the program for the settings have in common. */
export async function voiceoverOn(env: Env, report: Report): Promise<VoiceOverPort> {
  const [speech, cues] = await Promise.all([speechOn(env, report), cuesOn(env, report)]);
  return {
    store: new VoiceOverStore(openShared(voiceoverFile(env), report)),
    ...(speech ? { speech } : {}),
    ...(cues ? { cues } : {}),
  };
}

/** The reader of the shell, which hears also what is in the windows of programs. */
export async function readerOn(options: {
  readonly env: Env;
  readonly session: DBusConnection | null;
  readonly compositor: Compositor;
  readonly report: (message: string) => void;
}): Promise<VoiceOverPort> {
  const { env, session, compositor } = options;
  const report: Report = (error) => options.report(`VoiceOver: ${String(error)}`);
  const port = await voiceoverOn(env, report);
  if (!session) return port;
  const front = () => {
    const found = compositor.state().windows.find((one) => one.focused && !one.minimized);
    return found ? { id: found.id, title: found.title ?? '' } : null;
  };
  return { ...port, programs: new AtspiPrograms(session, front, report) };
}
