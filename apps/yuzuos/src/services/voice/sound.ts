/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Heard, type Going, type Listener, type Piece, type Speaker } from '@kgx/desktop/programs';
import { commandOf, lastLine, spawn, type Spawn } from './run.js';

export interface SoundOptions {
  /** The program that listens or plays: the shell shows it, and can take the microphone from it. */
  readonly id: string;
  readonly name: string;
  readonly start?: Spawn;
}

const shape = (rate: number, { id, name }: SoundOptions): readonly string[] => [
  '--raw',
  '--format=s16le',
  `--rate=${rate}`,
  '--channels=1',
  `--client-name=${name}`,
  `--stream-name=${name}`,
  `--property=application.id=${id}`,
];

/** Listens to the microphone via native PipeWire (`pw-record`, falling back to `parec`). */
export async function listenHere(
  rate: number,
  { heard, gone }: Listener,
  options: SoundOptions,
): Promise<Going> {
  const { start = spawn } = options;
  const pw = start === spawn ? await commandOf('pw-record', process.env) : null;
  const cmd = pw ?? 'parec';
  const args = pw
    ? [
        '--raw',
        '--format=s16',
        `--rate=${rate}`,
        '--channels=1',
        '--latency=20ms',
        '--properties',
        `{ application.name="${options.name}" application.id="${options.id}" media.name="${options.name}" }`,
        '-',
      ]
    : ['--latency-msec=20', ...shape(rate, options)];
  return new Promise((done, failed) => {
    const child = start(cmd, args);
    let said = '';
    let rest: Buffer = Buffer.alloc(0);
    let state: 'opens' | 'listens' | 'over' = 'opens';
    const stop = (): void => {
      state = 'over';
      child.kill();
    };
    child.stderr.on('data', (part: Buffer) => (said = (said + part.toString()).slice(-4000)));
    child.once('error', (error) => {
      state = 'over';
      failed(error);
    });
    child.once('close', () => {
      const before = state;
      state = 'over';
      if (before === 'opens') failed(new Error(lastLine(said) || 'No microphone answers.'));
      if (before === 'listens') gone();
    });
    child.stdout.on('data', (part: Buffer) => {
      if (state === 'over') return;
      const all = rest.length > 0 ? Buffer.concat([rest, part]) : part;
      const whole = all.length - (all.length % 2);
      rest = all.subarray(whole);
      const samples = new Int16Array(whole / 2);
      for (let at = 0; at < samples.length; at += 1) samples[at] = all.readInt16LE(at * 2);
      heard(samples);
      if (state === 'opens') {
        state = 'listens';
        done({ stop });
      }
    });
  });
}

/** So much is given ahead, in seconds: little enough that a stop is heard at once. */
const AHEAD = 0.35;
/** From the program to the ear. */
const LATE = 0.08;

export function playHere(
  rate: number,
  pieces: Iterator<Piece>,
  ended: () => void,
  options: SoundOptions & { readonly now?: () => number },
): Speaker {
  const { start = spawn, now = () => performance.now() / 1000 } = options;
  const child = start('pacat', [
    '--playback',
    `--latency-msec=${LATE * 1000}`,
    ...shape(rate, options),
  ]);
  const places = new Heard(rate);
  const began = now();
  let given = 0;
  let all = false;
  let stopped = false;
  let stoppedAt = 0;
  const at = (): number => (stopped ? stoppedAt : places.at(now() - began - LATE));
  const more = (): void => {
    // Where the computer stood still, the time that was lost is not made up for.
    given = Math.max(given, now() - began);
    while (!all && given < now() - began + AHEAD) {
      const { value, done } = pieces.next();
      if (done === true) {
        all = true;
        child.stdin.end();
        return;
      }
      const bytes = Buffer.alloc(value.samples.length * 2);
      value.samples.forEach((sample, index) =>
        bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), index * 2),
      );
      child.stdin.write(bytes);
      places.put(given, value);
      given += value.samples.length / rate;
    }
  };
  const over = (): void => {
    stoppedAt = at();
    stopped = true;
    clearInterval(timer);
  };
  const finish = (): void => {
    if (stopped) return;
    over();
    ended();
  };
  child.stdin.on('error', () => undefined);
  child.once('error', finish);
  child.once('close', finish);
  const timer = setInterval(more, 50);
  more();
  return {
    at,
    stop: () => {
      if (stopped) return;
      over();
      child.kill();
    },
  };
}
