/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const HEX = /^#[0-9a-f]{6}$/i;

/** Icons may come from a program's own file, so nothing but a colour gets through. */
export function colorOf(color: string): string {
  if (!HEX.test(color)) throw new TypeError(`Not a colour of an icon: ${color}`);
  return color;
}

export function mixHex(from: string, to: string, part: number): string {
  const channels = [1, 3, 5].map((at) => {
    const [a, b] = [from, to].map((color) => Number.parseInt(colorOf(color).slice(at, at + 2), 16));
    return Math.round((a ?? 0) + ((b ?? 0) - (a ?? 0)) * part)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
}
