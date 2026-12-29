/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createCanvas } from '@napi-rs/canvas';
import type { Draw } from '@kgx/desktop';

/** Draws signs for the reader of text with the faces of the computer. */
export function signDrawer(): Draw {
  const board = createCanvas(1, 1);
  const ctx = board.getContext('2d');
  return (sign, { family, weight, italic }, side, size, base) => {
    if (board.width !== side) board.width = side;
    if (board.height !== side) board.height = side;
    ctx.clearRect(0, 0, side, side);
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`;
    ctx.fillText(sign, Math.round(side / 5), base);
    const { data } = ctx.getImageData(0, 0, side, side);
    return Uint8Array.from({ length: side * side }, (_, at) => data[at * 4 + 3] ?? 0);
  };
}
