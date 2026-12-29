/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Sound } from './wav.js';

/** Bars in a second of the waveform. */
export const BARS = 50;
/** A tape that is quieter than this looks quiet. */
const QUIET = 90;

/** Sound that grows and is written over, with the height of its waves beside it. */
export class Tape {
  private samples: Int16Array;
  private bars: Uint8Array;
  private count = 0;
  private most = 0;

  constructor(
    readonly rate: number,
    begin?: Int16Array,
  ) {
    this.samples = new Int16Array(Math.max(rate * 10, begin?.length ?? 0));
    this.bars = new Uint8Array(1);
    if (begin) this.write(0, begin);
  }

  get length(): number {
    return this.count;
  }
  get seconds(): number {
    return this.count / this.rate;
  }

  /** Puts sound over what is there; past the end it grows. */
  write(at: number, sound: Int16Array): void {
    const end = at + sound.length;
    if (end > this.samples.length) {
      const larger = new Int16Array(Math.max(end, this.samples.length * 2));
      larger.set(this.samples.subarray(0, this.count));
      this.samples = larger;
    }
    this.samples.set(sound, at);
    this.count = Math.max(this.count, end);
    this.measure(at, end);
  }

  private measure(from: number, to: number): void {
    const width = this.rate / BARS;
    const last = Math.ceil(to / width);
    if (last > this.bars.length) {
      const larger = new Uint8Array(Math.max(last, this.bars.length * 2));
      larger.set(this.bars);
      this.bars = larger;
    }
    for (let bar = Math.floor(from / width); bar < last; bar += 1) {
      const end = Math.min(this.count, Math.round((bar + 1) * width));
      let most = 0;
      for (let at = Math.round(bar * width); at < end; at += 1)
        most = Math.max(most, Math.abs(this.samples[at]!));
      this.bars[bar] = Math.min(255, Math.round((most / 32767) * 255));
      this.most = Math.max(this.most, this.bars[bar]!);
    }
  }

  /** How high the waves are at a bar, 0..1: a quiet recording is seen as well as a loud one. */
  bar(index: number): number {
    return index >= 0 && index < this.barCount ? this.bars[index]! / Math.max(this.most, QUIET) : 0;
  }
  get barCount(): number {
    return Math.ceil((this.count / this.rate) * BARS);
  }

  /** What is on it now. It stays as it is only until something is written. */
  sound(): Sound {
    return { rate: this.rate, samples: this.samples.subarray(0, this.count) };
  }
}

const placeOf = ({ rate, samples }: Sound, seconds: number): number =>
  Math.max(0, Math.min(samples.length, Math.round(seconds * rate)));

const joined = (rate: number, parts: readonly Int16Array[]): Sound => {
  const samples = new Int16Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) {
    samples.set(part, at);
    at += part.length;
  }
  return { rate, samples };
};

/** Only what is between two times. */
export const trimmed = (sound: Sound, from: number, to: number): Sound =>
  joined(sound.rate, [sound.samples.subarray(placeOf(sound, from), placeOf(sound, to))]);

const SEAM = 0.004;

/** All but what is between two times. The ends flow into each other, so that no click is heard. */
export function without(sound: Sound, from: number, to: number): Sound {
  const { rate, samples } = sound;
  const [first, second] = [placeOf(sound, from), placeOf(sound, to)];
  const cut = joined(rate, [samples.subarray(0, first), samples.subarray(second)]);
  const seam = Math.min(Math.round(SEAM * rate), first, samples.length - second);
  for (let at = 0; at < seam; at += 1) {
    const share = (at + 1) / (seam + 1);
    const before = samples[first - seam + at]!;
    const after = samples[Math.max(0, second - seam + at)]!;
    cut.samples[first - seam + at] = before * (1 - share) + after * share;
  }
  return cut;
}
