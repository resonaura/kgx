/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createCanvas } from '@napi-rs/canvas';
import { expect, it } from 'vitest';
import { createNativeCanvas, installKgxCanvasGlobals } from '../src/index.js';

it('draws one of its canvases on another one', () => {
  const small = createNativeCanvas(4, 4);
  const pen = small.getContext('2d');
  if (!pen) throw new Error('There is no context.');
  pen.fillStyle = '#ff0000';
  pen.fillRect(0, 0, 4, 4);
  const large = createNativeCanvas(8, 8);
  const brush = large.getContext('2d');
  if (!brush) throw new Error('There is no context.');
  Reflect.apply(brush.drawImage, brush, [small, 2, 2]);
  expect([...brush.getImageData(3, 3, 1, 1).data]).toEqual([255, 0, 0, 255]);
  expect([...brush.getImageData(0, 0, 1, 1).data]).toEqual([0, 0, 0, 0]);
});

it('reads a picture for programs that know only the web', async () => {
  installKgxCanvasGlobals();
  const source = createCanvas(3, 2);
  const png = source.toBuffer('image/png');
  const picture = await createImageBitmap(new Blob([new Uint8Array(png)], { type: 'image/png' }));
  expect([picture.width, picture.height]).toEqual([3, 2]);
});
