/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const CUES = [
  'move',
  'edge',
  'press',
  'enter',
  'leave',
  'area',
  'news',
  'on',
  'off',
  'no',
] as const;
export type Cue = (typeof CUES)[number];

export interface CueOutput {
  readonly id: string;
  readonly name: string;
}
/** Plays the short sounds of the reader. */
export interface CuePort {
  /** `pan` is from -1 on the left to 1 on the right. */
  readonly play: (cue: Cue, how: { readonly pan: number; readonly output: string | null }) => void;
  /** Left out where the sounds go only where all others go. */
  readonly outputs?: () => Promise<readonly CueOutput[]>;
}

interface Tone {
  /** In hertz, at its beginning and its end. */
  readonly from: number;
  readonly to: number;
  /** In seconds. */
  readonly at: number;
  readonly long: number;
  readonly gain: number;
}
const TONES: Readonly<Record<Cue, readonly Tone[]>> = {
  move: [{ from: 1250, to: 1180, at: 0, long: 0.035, gain: 0.35 }],
  edge: [{ from: 210, to: 150, at: 0, long: 0.13, gain: 0.8 }],
  press: [
    { from: 900, to: 880, at: 0, long: 0.05, gain: 0.45 },
    { from: 1350, to: 1320, at: 0.045, long: 0.07, gain: 0.4 },
  ],
  enter: [
    { from: 520, to: 780, at: 0, long: 0.12, gain: 0.45 },
    { from: 1040, to: 1560, at: 0.02, long: 0.1, gain: 0.15 },
  ],
  leave: [
    { from: 780, to: 520, at: 0, long: 0.12, gain: 0.45 },
    { from: 1560, to: 1040, at: 0.02, long: 0.1, gain: 0.15 },
  ],
  area: [{ from: 660, to: 660, at: 0, long: 0.09, gain: 0.4 }],
  news: [
    { from: 988, to: 988, at: 0, long: 0.08, gain: 0.3 },
    { from: 1319, to: 1319, at: 0.08, long: 0.14, gain: 0.3 },
  ],
  on: [
    { from: 523, to: 523, at: 0, long: 0.14, gain: 0.4 },
    { from: 659, to: 659, at: 0.1, long: 0.14, gain: 0.4 },
    { from: 784, to: 784, at: 0.2, long: 0.26, gain: 0.4 },
  ],
  off: [
    { from: 784, to: 784, at: 0, long: 0.14, gain: 0.4 },
    { from: 659, to: 659, at: 0.1, long: 0.14, gain: 0.4 },
    { from: 523, to: 523, at: 0.2, long: 0.26, gain: 0.4 },
  ],
  no: [
    { from: 240, to: 230, at: 0, long: 0.09, gain: 0.6 },
    { from: 240, to: 230, at: 0.13, long: 0.12, gain: 0.6 },
  ],
};

/** The sound itself, made here, so that no file has to come with the system. */
export function cueWave(cue: Cue, rate: number): Float32Array<ArrayBuffer> {
  const tones = TONES[cue];
  const long = Math.max(...tones.map(({ at, long: lasts }) => at + lasts));
  const wave = new Float32Array(Math.ceil(long * rate));
  for (const { from, to, at, long: lasts, gain } of tones) {
    const first = Math.round(at * rate);
    const count = Math.floor(lasts * rate);
    let phase = 0;
    for (let step = 0; step < count && first + step < wave.length; step += 1) {
      const part = step / count;
      phase += (2 * Math.PI * (from + (to - from) * part)) / rate;
      // It rises within 4 ms, so that it does not click, and fades like a struck bar.
      const shape = Math.min(1, step / (0.004 * rate)) * (1 - part) ** 2;
      wave[first + step] = (wave[first + step] ?? 0) + Math.sin(phase) * shape * gain;
    }
  }
  return wave;
}

/** Where a thing is heard: as far to the side as it is on the screen, but never in one ear only. */
export function panOf(middle: number, left: number, width: number): number {
  if (width <= 0) return 0;
  const part = Math.min(1, Math.max(0, (middle - left) / width));
  return Math.round((part * 2 - 1) * 0.9 * 100) / 100;
}

/** The parts of the left and of the right ear, which are as loud together at any place. */
export function earsOf(pan: number): readonly [number, number] {
  const angle = ((Math.min(1, Math.max(-1, pan)) + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

/** A sound file of two channels, for players that take only files. */
export function cueFile(cue: Cue, pan: number, rate = 48_000): Uint8Array<ArrayBuffer> {
  const wave = cueWave(cue, rate);
  const [left, right] = earsOf(pan);
  const size = wave.length * 4;
  const bytes = new Uint8Array(44 + size);
  const view = new DataView(bytes.buffer);
  const write = (at: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) bytes[at + index] = text.charCodeAt(index);
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + size, true);
  write(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, size, true);
  wave.forEach((value, index) => {
    const loud = Math.min(1, Math.max(-1, value)) * 32_767;
    view.setInt16(44 + index * 4, Math.round(loud * left), true);
    view.setInt16(46 + index * 4, Math.round(loud * right), true);
  });
  return bytes;
}
