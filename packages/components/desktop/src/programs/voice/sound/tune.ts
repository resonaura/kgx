/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Sound } from './wav.js';

/** Steps of a tune: how many half tones above the lowest A, and how many beats. */
type Note = readonly [tone: number, beats: number];

const HUM: readonly Note[] = [
  [12, 1],
  [16, 1],
  [19, 1.5],
  [21, 0.5],
  [19, 2],
  [-1, 1],
  [17, 1],
  [16, 1],
  [14, 1.5],
  [12, 0.5],
  [14, 2],
  [-1, 1.5],
  [12, 1],
  [16, 1],
  [19, 1.5],
  [24, 0.5],
  [21, 2],
  [-1, 1],
  [19, 1],
  [17, 1],
  [16, 1],
  [14, 1],
  [12, 3],
];
const STRINGS: readonly Note[] = [
  [0, 0.5],
  [7, 0.5],
  [12, 0.5],
  [16, 0.5],
  [12, 0.5],
  [7, 0.5],
  [5, 0.5],
  [12, 0.5],
  [17, 0.5],
  [21, 0.5],
  [17, 0.5],
  [12, 0.5],
  [7, 0.5],
  [14, 0.5],
  [19, 0.5],
  [23, 0.5],
  [19, 0.5],
  [14, 0.5],
  [0, 0.5],
  [7, 0.5],
  [12, 0.5],
  [16, 0.5],
  [19, 1.5],
];

/** Noise that is the same each time. */
function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

function hum(at: number, tone: number, beat: number): number {
  const pitch = 110 * 2 ** (tone / 12);
  const swing = 1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * at) * Math.min(1, at * 3);
  const wave = (over: number, share: number): number =>
    share * Math.sin(2 * Math.PI * pitch * over * at * swing);
  const shape = Math.min(1, at / 0.07) * Math.min(1, Math.max(0, beat - at) / 0.12);
  return shape * (wave(1, 0.6) + wave(2, 0.24) + wave(3, 0.1) + wave(4, 0.04));
}
function string(at: number, tone: number): number {
  const pitch = 110 * 2 ** (tone / 12);
  let sum = 0;
  for (let over = 1; over <= 6; over += 1)
    sum += (Math.sin(2 * Math.PI * pitch * over * at) / over) * Math.exp(-at * (1.6 + over * 0.9));
  return 0.62 * sum * Math.min(1, at / 0.004);
}

const plan = (kind: TuneKind) =>
  kind === 'hum' ? { notes: HUM, beat: 0.62, ring: 0 } : { notes: STRINGS, beat: 0.56, ring: 1.6 };
export type TuneKind = 'hum' | 'strings';

/** How long a tune is, in samples. */
export function tuneLength(kind: TuneKind, rate: number): number {
  const { notes, beat, ring } = plan(kind);
  return Math.round((notes.reduce((sum, [, beats]) => sum + beats * beat, 0) + ring + 0.8) * rate);
}

/** Two short recordings to begin with: someone hums a tune, and someone tries strings. */
export function tuneOf(kind: TuneKind, rate: number): Sound {
  const { notes, beat, ring } = plan(kind);
  const mixed = new Float32Array(tuneLength(kind, rate));
  const room = noise(kind === 'hum' ? 7 : 11);
  let from = 0.4;
  for (const [tone, beats] of notes) {
    const long = beats * beat;
    const end = kind === 'hum' ? long : long + ring;
    if (tone >= 0)
      for (let index = 0; index < end * rate; index += 1) {
        const place = Math.round(from * rate) + index;
        if (place >= mixed.length) break;
        const at = index / rate;
        mixed[place]! += kind === 'hum' ? hum(at, tone, long) : string(at, tone);
      }
    from += long;
  }
  let low = 0;
  return {
    rate,
    samples: Int16Array.from(mixed, (value) => {
      low = low * 0.96 + room() * 0.04;
      return Math.tanh(value * 0.55 + low * 0.03) * 24_000;
    }),
  };
}
