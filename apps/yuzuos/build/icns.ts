/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createCanvas, loadImage } from '@napi-rs/canvas';

/** The kinds of a picture in an `icns` file, by the side of the square in pixels. */
const KINDS = [
  [128, 'ic07'],
  [256, 'ic08'],
  [512, 'ic09'],
  [1024, 'ic10'],
] as const;

function part(kind: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(kind, 0, 'latin1');
  head.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([head, data]);
}

/** The icon of a bundle for systems that do not read `svg`. */
export async function icnsOf(svg: string): Promise<Buffer> {
  const image = await loadImage(Buffer.from(svg));
  const parts = KINDS.map(([side, kind]) => {
    const canvas = createCanvas(side, side);
    canvas.getContext('2d').drawImage(image, 0, 0, side, side);
    return part(kind, canvas.toBuffer('image/png'));
  });
  return part('icns', Buffer.concat(parts));
}
