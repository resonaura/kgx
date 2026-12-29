/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Span } from './quiet.js';
import type { Sound } from './wav.js';

/** A piece that is heard next, and where in the recording it is from. */
export interface Piece {
  readonly samples: Float32Array;
  readonly from: number;
  readonly to: number;
}

/** A window of the voice: long enough for the lowest tones, short enough not to echo. */
const WINDOW = 0.03;
const SEEK = 0.012;
/** Only every second value is compared: it finds the same place in a quarter of the time. */
const SPARSE = 2;

const hann = (length: number): Float32Array =>
  Float32Array.from(
    { length },
    (_, at) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (at + 0.5)) / length),
  );

/** The place near `near` where the sound goes on most like it did after `like`. */
function alike(samples: Int16Array, like: number, near: number, reach: number, width: number) {
  let [best, place] = [-Infinity, near];
  for (let at = Math.max(0, near - reach); at <= near + reach; at += SPARSE) {
    let [sum, power] = [0, 1];
    for (let index = 0; index < width; index += SPARSE) {
      const value = samples[at + index] ?? 0;
      sum += value * (samples[like + index] ?? 0);
      power += value * value;
    }
    const score = sum / Math.sqrt(power);
    if (score > best) [best, place] = [score, at];
  }
  return place;
}

/**
 * The sound from a place on, faster or slower but at the same pitch, and only in the spans given.
 * It is made piece by piece while it is listened to.
 */
export function* flow(
  { rate, samples }: Sound,
  from: number,
  speed: number,
  spans: readonly Span[] = [{ from: 0, to: samples.length }],
): Generator<Piece> {
  const half = Math.round((WINDOW * rate) / 2);
  const window = hann(half * 2);
  const reach = Math.round(SEEK * rate);
  for (const span of spans) {
    let at = Math.max(from, span.from);
    if (speed === 1) {
      const step = Math.round(rate / 5);
      for (; at < span.to; at += step) {
        const to = Math.min(span.to, at + step);
        yield {
          from: at,
          to,
          samples: Float32Array.from(samples.subarray(at, to), (v) => v / 32768),
        };
      }
      continue;
    }
    // Windows half over each other; each is taken where it carries on the wave of the last.
    let tail: Float32Array | null = null;
    let next = at;
    for (let wanted = at; wanted < span.to;) {
      const place = tail
        ? alike(samples, next, Math.round(wanted), reach, half)
        : Math.round(wanted);
      const piece = new Float32Array(half);
      const after = new Float32Array(half);
      for (let index = 0; index < half; index += 1) {
        const value = (samples[place + index] ?? 0) / 32768;
        piece[index] = tail ? value * window[index]! + tail[index]! : value;
        after[index] = ((samples[place + half + index] ?? 0) / 32768) * window[half + index]!;
      }
      tail = after;
      next = place + half;
      const to = wanted + half * speed;
      yield { from: Math.round(wanted), to: Math.min(span.to, Math.round(to)), samples: piece };
      wanted = to;
    }
  }
}
