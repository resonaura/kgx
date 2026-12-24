/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// A picture of every look: node sheet.ts <out.png> [image…]
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { decodeWithCanvas } from '../../dist/canvas.js';
import { createAppIcons, encodePngRgba } from '../../dist/node/index.js';
import { SOURCES } from './sources.ts';

const [out = 'icons.png', ...paths] = process.argv.slice(2);
const cacheRoot = mkdtempSync(join(tmpdir(), 'kgx-sheet-'));
const icons = createAppIcons({ cacheRoot, decode: decodeWithCanvas });
const sources = [
  ...SOURCES.filter(({ name }) => name !== 'empty').map(({ rgba, width, height }) =>
    encodePngRgba(rgba, width, height),
  ),
  ...paths,
];
const cell = 104;
const canvas = createCanvas(cell * 7, cell * sources.length);
const context = canvas.getContext('2d');
const wall = context.createLinearGradient(0, 0, canvas.width, canvas.height);
wall.addColorStop(0, '#3b6fb6');
wall.addColorStop(0.5, '#b86a9c');
wall.addColorStop(1, '#f0a35c');
context.fillStyle = wall;
context.fillRect(0, 0, canvas.width, canvas.height);
for (const [row, source] of sources.entries()) {
  const looks = await icons.variants(source, '#bf5af2');
  const pictures = [source, ...Object.values(looks ?? {}).map(({ png }) => png)];
  for (const [column, picture] of pictures.entries()) {
    const image = await loadImage(picture instanceof Uint8Array ? Buffer.from(picture) : picture);
    const scale = 88 / Math.max(image.width, image.height);
    const [w, h] = [image.width * scale, image.height * scale];
    context.drawImage(image, column * cell + (cell - w) / 2, row * cell + (cell - h) / 2, w, h);
  }
}
writeFileSync(out, canvas.toBuffer('image/png'));
await icons.dispose();
rmSync(cacheRoot, { recursive: true, force: true });
