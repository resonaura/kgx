/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * How pictures look, in 64 bits: whether each of 8×8 places is brighter than the one beside it.
 * Another size, another format or a little more light change a few of them at most.
 */
const WIDE = 9;
const HIGH = 8;

/** So many bits may be different in two pictures that are taken for the same. */
export const ALIKE = 6;

export function lookOf(
  { width, height }: { readonly width: number; readonly height: number },
  pixels: Uint8ClampedArray | Uint8Array,
): string {
  const light = new Float64Array(WIDE * HIGH);
  for (let row = 0; row < HIGH; row += 1)
    for (let column = 0; column < WIDE; column += 1) {
      const [left, right] = [(column * width) / WIDE, ((column + 1) * width) / WIDE];
      const [top, bottom] = [(row * height) / HIGH, ((row + 1) * height) / HIGH];
      const [stepX, stepY] = [(right - left) / 6, (bottom - top) / 6];
      let sum = 0;
      for (let y = 0; y < 6; y += 1)
        for (let x = 0; x < 6; x += 1) {
          const at =
            (Math.min(height - 1, Math.floor(top + (y + 0.5) * stepY)) * width +
              Math.min(width - 1, Math.floor(left + (x + 0.5) * stepX))) *
            4;
          sum +=
            0.299 * (pixels[at] ?? 0) +
            0.587 * (pixels[at + 1] ?? 0) +
            0.114 * (pixels[at + 2] ?? 0);
        }
      light[row * WIDE + column] = sum / 36;
    }
  let out = '';
  for (let row = 0; row < HIGH; row += 1) {
    let byte = 0;
    for (let column = 0; column < 8; column += 1) {
      const at = row * WIDE + column;
      // Flat places say nothing, and noise must not decide for them.
      if ((light[at + 1] ?? 0) - (light[at] ?? 0) > 0.6) byte |= 1 << column;
    }
    out += byte.toString(16).padStart(2, '0');
  }
  return out;
}

const bitsOf = (look: string): bigint => BigInt(`0x${look}`);

function count(bits: bigint): number {
  let left = bits;
  let sum = 0;
  while (left > 0n) {
    left &= left - 1n;
    sum += 1;
  }
  return sum;
}

/** In how many places two of them differ. */
export const farFrom = (one: string, other: string): number => count(bitsOf(one) ^ bitsOf(other));

interface Seen {
  readonly id: string;
  readonly look: string | null;
  readonly width?: number;
  readonly height?: number;
}

/** Of the same shape, turned or not. */
function shaped(one: Seen, other: Seen): boolean {
  if (!one.width || !one.height || !other.width || !other.height) return true;
  const ratio = one.width / one.height / (other.width / other.height);
  return Math.abs(ratio - 1) < 0.03;
}

/** Photos that look the same, together. Those that nothing looks like are left out. */
export function twinsOf<T extends Seen>(photos: readonly T[]): readonly (readonly T[])[] {
  const known = photos.flatMap((photo) =>
    // One that is flat all over looks like every other flat one.
    photo.look && !/^0+$/.test(photo.look) ? [{ photo, bits: bitsOf(photo.look) }] : [],
  );
  const groups: { readonly of: T[]; readonly bits: bigint }[] = [];
  for (const { photo, bits } of known) {
    const group = groups.find(
      ({ of: [first], bits: own }) =>
        first !== undefined && count(own ^ bits) <= ALIKE && shaped(first, photo),
    );
    if (group) group.of.push(photo);
    else groups.push({ of: [photo], bits });
  }
  return groups.map(({ of }) => of).filter(({ length }) => length > 1);
}
