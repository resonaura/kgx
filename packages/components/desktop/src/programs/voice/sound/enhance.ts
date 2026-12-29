/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Fourier } from './fourier.js';
import type { Sound } from './wav.js';

const FRAME = 1024;
const STEP = FRAME / 4;
/** Noise is never taken away whole: what would be left of it rings. */
const FLOOR = 0.12;
const OVER = 1.8;
/** Tones on each side that are looked at together: the noise of one alone jumps too much. */
const BESIDE = 2;
/** The quietest moments of such a group are so much below its usual noise. */
const QUIET = 1.7;

/** How much each tone is let through: no rumble below the voice, and a little more of what makes
 * words clear. */
const toneGain = (hertz: number): number => {
  const low = 1 / Math.sqrt(1 + (85 / Math.max(1, hertz)) ** 6);
  const bell = (middle: number, wide: number, by: number): number =>
    1 + by * Math.exp(-(Math.log2(Math.max(1, hertz) / middle) ** 2) / (2 * wide * wide));
  return low * bell(3400, 0.75, 0.6) * bell(320, 0.5, -0.18);
};

/** How strong the sound is around each tone. */
function powerOf(real: Float64Array, other: Float64Array, out: Float32Array): Float32Array {
  const last = FRAME / 2;
  let sum = 0;
  const power = (tone: number): number => {
    const at = tone < 0 ? -tone : tone > last ? 2 * last - tone : tone;
    return real[at]! ** 2 + other[at]! ** 2;
  };
  for (let tone = -BESIDE; tone < BESIDE; tone += 1) sum += power(tone);
  for (let tone = 0; tone <= last; tone += 1) {
    sum += power(tone + BESIDE);
    out[tone] = Math.max(0, sum) / (2 * BESIDE + 1);
    sum -= power(tone - BESIDE);
  }
  return out;
}

/** How strong each tone of the steady noise is: what stays in the quietest moments. */
function noiseOf(powers: readonly Float32Array[]): Float32Array {
  const noise = new Float32Array(FRAME / 2 + 1);
  const row = new Float32Array(powers.length);
  for (let tone = 0; tone < noise.length; tone += 1) {
    powers.forEach((power, at) => (row[at] = power[tone]!));
    row.sort();
    noise[tone] = (row[Math.floor((row.length - 1) * 0.15)] ?? 0) * QUIET;
  }
  return noise;
}

/**
 * The same recording without its noise and rumble, clearer, and as loud as speech should be.
 * `rest` is waited for now and then, to let the window go on.
 */
export async function enhanced(sound: Sound, rest?: () => Promise<void>): Promise<Sound> {
  const { rate, samples } = sound;
  if (samples.length === 0) return sound;
  const fourier = new Fourier(FRAME);
  const window = Float64Array.from({ length: FRAME }, (_, at) =>
    Math.sin((Math.PI * (at + 0.5)) / FRAME),
  );
  const tones = Float32Array.from({ length: FRAME / 2 + 1 }, (_, at) =>
    toneGain((at * rate) / FRAME),
  );
  const [real, other] = [new Float64Array(FRAME), new Float64Array(FRAME)];
  const frames = Math.ceil(samples.length / STEP) + 3;
  const load = (frame: number): void => {
    const from = (frame - 3) * STEP;
    for (let at = 0; at < FRAME; at += 1)
      real[at] = ((samples[from + at] ?? 0) / 32768) * window[at]!;
    other.fill(0);
    fourier.run(real, other);
  };

  // A few hundred moments from all over the recording tell what its noise is.
  const looks = Math.min(frames, 400);
  const powers: Float32Array[] = [];
  for (let look = 0; look < looks; look += 1) {
    load(Math.floor((look * frames) / looks));
    powers.push(powerOf(real, other, new Float32Array(FRAME / 2 + 1)));
  }
  const noise = noiseOf(powers);

  const out = new Float32Array(samples.length);
  const around = new Float32Array(FRAME / 2 + 1);
  const gains = new Float32Array(FRAME / 2 + 1).fill(1);
  for (let frame = 0; frame < frames; frame += 1) {
    if (rest && frame % 512 === 511) await rest();
    load(frame);
    powerOf(real, other, around);
    for (let tone = 0; tone <= FRAME / 2; tone += 1) {
      const wanted = Math.max(
        FLOOR,
        Math.sqrt(Math.max(0, 1 - (OVER * noise[tone]!) / (around[tone]! + 1e-12))),
      );
      // It opens at once and closes slowly, so that the ends of words stay.
      gains[tone] = wanted > gains[tone]! ? wanted : gains[tone]! * 0.7 + wanted * 0.3;
      const gain = gains[tone]! * tones[tone]!;
      real[tone] = real[tone]! * gain;
      other[tone] = other[tone]! * gain;
      if (tone > 0 && tone < FRAME / 2) {
        real[FRAME - tone] = real[tone]!;
        other[FRAME - tone] = -other[tone]!;
      }
    }
    fourier.run(real, other, true);
    const from = (frame - 3) * STEP;
    for (let at = Math.max(0, -from); at < FRAME && from + at < out.length; at += 1)
      out[from + at]! += (real[at]! * window[at]!) / 2;
  }
  return { rate, samples: louder(out, rate) };
}

/** Brings quiet and loud speech together, and lets nothing go over. */
function louder(sound: Float32Array, rate: number): Int16Array {
  let sum = 0;
  let count = 0;
  for (const value of sound)
    if (Math.abs(value) > 0.01) {
      sum += value * value;
      count += 1;
    }
  const usual = Math.sqrt(sum / Math.max(1, count)) || 1;
  const gain = Math.min(12, 0.13 / usual);
  const rise = Math.exp(-1 / (rate * 0.006));
  const fall = Math.exp(-1 / (rate * 0.18));
  let level = 0;
  return Int16Array.from(sound, (value) => {
    const wanted = value * gain;
    const now = Math.abs(wanted);
    const share = now > level ? rise : fall;
    level = level * share + now * (1 - share);
    // Above the limit only a third of the rest is let through.
    const over = level > 0.2 ? (0.2 / level) ** (2 / 3) : 1;
    return Math.max(-1, Math.min(1, Math.tanh(wanted * over * 1.1))) * 32000;
  });
}
