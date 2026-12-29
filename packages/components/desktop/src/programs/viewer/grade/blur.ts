/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** One way of a blur: every pixel becomes the mean of those up to `radius` away on its line. */
function blurLines(
  src: Uint8ClampedArray,
  out: Uint8ClampedArray,
  lines: number,
  length: number,
  lineStep: number,
  step: number,
  radius: number,
): void {
  const size = radius * 2 + 1;
  for (let line = 0; line < lines; line += 1) {
    const start = line * lineStep;
    const last = start + (length - 1) * step;
    for (let ch = 0; ch < 3; ch += 1) {
      let sum = (src[start + ch] ?? 0) * (radius + 1);
      for (let i = 1; i <= radius; i += 1) sum += src[Math.min(last, start + i * step) + ch] ?? 0;
      for (let i = 0; i < length; i += 1) {
        const at = start + i * step;
        out[at + ch] = sum / size;
        const enters = src[Math.min(last, at + (radius + 1) * step) + ch] ?? 0;
        const leaves = src[Math.max(start, at - radius * step) + ch] ?? 0;
        sum += enters - leaves;
      }
    }
  }
}

/** A few of them after each other are close to a soft lens. */
export function boxBlur(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  passes: number,
  radius: number,
): Uint8ClampedArray<ArrayBuffer> {
  const cur = new Uint8ClampedArray(src);
  const half = new Uint8ClampedArray(src);
  for (let pass = 0; pass < passes; pass += 1) {
    blurLines(cur, half, height, width, width * 4, 4, radius);
    blurLines(half, cur, width, height, 4, width * 4, radius);
  }
  return cur;
}
