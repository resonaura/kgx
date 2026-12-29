/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The fast Fourier transform in place, for a length that is a power of two. */
export class Fourier {
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly order: Uint32Array;

  constructor(readonly length: number) {
    const angle = (at: number): number => (2 * Math.PI * at) / length;
    this.cos = Float64Array.from({ length: length / 2 }, (_, at) => Math.cos(angle(at)));
    this.sin = Float64Array.from({ length: length / 2 }, (_, at) => Math.sin(angle(at)));
    const bits = Math.log2(length);
    this.order = Uint32Array.from({ length }, (_, at) => {
      let turned = 0;
      for (let bit = 0; bit < bits; bit += 1) if (at & (1 << bit)) turned |= 1 << (bits - 1 - bit);
      return turned;
    });
  }

  run(real: Float64Array, other: Float64Array, back = false): void {
    const { length, order, cos, sin } = this;
    for (let at = 0; at < length; at += 1) {
      const to = order[at]!;
      if (to <= at) continue;
      [real[at], real[to]] = [real[to]!, real[at]!];
      [other[at], other[to]] = [other[to]!, other[at]!];
    }
    const sign = back ? 1 : -1;
    for (let size = 2; size <= length; size *= 2) {
      const [half, step] = [size / 2, length / size];
      for (let from = 0; from < length; from += size)
        for (let index = 0; index < half; index += 1) {
          const [a, b] = [from + index, from + index + half];
          const [c, s] = [cos[index * step]!, sign * sin[index * step]!];
          const x = real[b]! * c - other[b]! * s;
          const y = real[b]! * s + other[b]! * c;
          real[b] = real[a]! - x;
          other[b] = other[a]! - y;
          real[a] = real[a]! + x;
          other[a] = other[a]! + y;
        }
    }
    if (!back) return;
    for (let at = 0; at < length; at += 1) {
      real[at] = real[at]! / length;
      other[at] = other[at]! / length;
    }
  }
}
