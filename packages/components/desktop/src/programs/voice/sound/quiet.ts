/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Sound } from './wav.js';

export interface Span {
  /** In samples. */
  readonly from: number;
  readonly to: number;
}

const STEP = 0.02;
/** A pause shorter than this belongs to the talk. */
const SHORT = 0.5;
/** Left on both sides of a pause that is skipped. */
const BREATH = 0.12;

/** The pauses of a sound. What counts as quiet depends on how loud the rest of it is. */
export function pausesOf({ rate, samples }: Sound): readonly Span[] {
  const step = Math.round(rate * STEP);
  const levels = Float32Array.from({ length: Math.ceil(samples.length / step) }, (_, index) => {
    const end = Math.min(samples.length, (index + 1) * step);
    let sum = 0;
    for (let at = index * step; at < end; at += 1) sum += samples[at]! ** 2;
    return Math.sqrt(sum / Math.max(1, end - index * step));
  });
  if (levels.length === 0) return [];
  const sorted = Float32Array.from(levels).sort();
  const at = (share: number): number => sorted[Math.floor((sorted.length - 1) * share)] ?? 0;
  const [noise, loud] = [at(0.1), at(0.95)];
  // Steady sound has no pauses, and complete silence is one.
  const limit = Math.max(40, Math.min(noise * 2.5, loud * 0.18), loud * 0.04);
  const pauses: Span[] = [];
  let begin = -1;
  for (let index = 0; index <= levels.length; index += 1) {
    const quiet = index < levels.length && levels[index]! < limit;
    if (quiet && begin < 0) begin = index;
    if (quiet || begin < 0) continue;
    if ((index - begin) * STEP >= SHORT) {
      const from = begin === 0 ? 0 : begin * step + Math.round(BREATH * rate);
      const to =
        index === levels.length ? samples.length : index * step - Math.round(BREATH * rate);
      if (to > from) pauses.push({ from, to });
    }
    begin = -1;
  }
  return pauses;
}

/** What is left when the pauses are gone. */
export function talkOf(sound: Sound, pauses: readonly Span[]): readonly Span[] {
  const talk: Span[] = [];
  let from = 0;
  for (const pause of [...pauses, { from: sound.samples.length, to: sound.samples.length }]) {
    if (pause.from > from) talk.push({ from, to: pause.from });
    from = pause.to;
  }
  return talk;
}
