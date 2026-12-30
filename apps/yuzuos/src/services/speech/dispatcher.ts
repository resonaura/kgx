/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue, type SpeechPort, type SpeechState, type Voice } from '@kgx/desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { commandOf, lastLine, run, spawn, type Spawn } from '../voice/run.js';

/** `spd-say -L` writes a table of name, language and variant below a line with their titles. */
export function voicesOf(table: string): readonly Voice[] {
  const lines = table.split('\n').slice(1);
  return lines.flatMap((line): readonly Voice[] => {
    // Names may have blanks; the two last columns have none.
    const [, name = '', language = ''] = /^\s*(\S.*?)\s+(\S+)\s+(\S+)\s*$/.exec(line) ?? [];
    if (name === '' || !/^[a-z]{2,3}(?:[-_]\w+)*$/i.test(language)) return [];
    return [{ id: name, name, language: language.replaceAll('_', '-'), local: true }];
  });
}

const within = (value: number): number => Math.round(Math.min(100, Math.max(-100, value)));
/** The scales of Speech Dispatcher go from -100 to 100, where 0 is how a voice is by itself. */
export const scaleOf = (factor: number): number =>
  within(factor < 1 ? (factor - 1) * 200 : (factor - 1) * 100);

/** Speaks through Speech Dispatcher, which knows the voices of the computer. */
export function openSpeech(command: string, voices: readonly Voice[], start: Spawn): SpeechPort {
  const value = createValue<SpeechState>({ voices, speaking: false, intones: true });
  let end: (() => void) | undefined;
  const stop = (): void => {
    end?.();
    end = undefined;
  };
  return {
    state: value.state,
    subscribe: value.subscribe,
    stop,
    speak: ({ text, voice, language, rate = 1, pitch = 1, volume = 1, intonation = 1 }) => {
      stop();
      const args = ['--wait', '--rate', String(scaleOf(rate))];
      args.push('--pitch', String(within((pitch - 1) * 100)));
      args.push('--volume', String(within(volume * 200 - 100)));
      // Older ones do not know this, so that they get it only when it is wanted.
      if (intonation !== 1) args.push('--pitch-range', String(within((intonation - 1) * 100)));
      const known = voices.find(({ id }) => id === voice);
      const [tongue] = (known?.language ?? language ?? '').split('-');
      if (tongue) args.push('--language', tongue);
      if (known) args.push('--synthesis-voice', known.id);
      return new Promise((done, failed) => {
        const child = start(command, [...args, '--', text]);
        let said = '';
        let over = false;
        const finish = (tell: () => void): void => {
          if (over) return;
          over = true;
          if (end === stopped) end = undefined;
          value.set((was) => ({ ...was, speaking: false }));
          tell();
        };
        const stopped = (): void =>
          finish(() => {
            child.kill();
            // What was handed over is spoken on without this.
            start(command, ['--cancel']).once('error', () => undefined);
            done(false);
          });
        end = stopped;
        value.set((was) => ({ ...was, speaking: true }));
        child.stderr.on('data', (part: Buffer) => (said = (said + part.toString()).slice(-4000)));
        child.once('error', (error) => finish(() => failed(error)));
        child.once('close', (code) =>
          finish(() => {
            if (code === 0) done(true);
            else failed(new Error(lastLine(said) || `${command} ended with ${code}.`));
          }),
        );
      });
    },
  };
}

/** The voices of the computer. Undefined where it has none. */
export async function voicesOn(
  env: Env,
  report: (error: unknown) => void,
): Promise<SpeechPort | undefined> {
  const command = await commandOf('spd-say', env);
  if (command === null) return undefined;
  const table = await run(command, ['--list-synthesis-voices']).catch((error: unknown) => {
    // It speaks with the voice that it has by itself all the same.
    report(error);
    return Buffer.alloc(0);
  });
  return openSpeech(command, voicesOf(table.toString()), spawn);
}
