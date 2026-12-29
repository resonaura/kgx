/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Piece } from '@kgx/desktop/programs';
import { playHere, type SoundOptions } from '../../voice/sound.js';

const RATE = 48_000;
const NOTES = {
  sent: { pitches: [392, 587.3, 880], step: 0.07, long: 0.22 },
  new: { pitches: [659.3, 987.8], step: 0.13, long: 0.6 },
} as const;
export type Chime = keyof typeof NOTES;

/** Short notes after each other: up and away for a letter that goes, two bells for one that comes. */
export function chimeOf(what: Chime): Piece {
  const { pitches, step, long } = NOTES[what];
  const seconds = (pitches.length - 1) * step + long;
  const samples = new Float32Array(Math.ceil(seconds * RATE));
  for (const [at, pitch] of pitches.entries()) {
    const begin = Math.round(at * step * RATE);
    for (let one = 0; one < long * RATE && begin + one < samples.length; one += 1) {
      const time = one / RATE;
      const loud = 0.09 * Math.min(1, time / 0.012) * Math.exp((-6.8 * time) / long);
      samples[begin + one] =
        (samples[begin + one] ?? 0) + loud * Math.sin(2 * Math.PI * pitch * time);
    }
  }
  return { samples, from: 0, to: seconds };
}

export function chime(what: Chime, options: SoundOptions): void {
  playHere(RATE, [chimeOf(what)][Symbol.iterator](), () => undefined, options);
}
