/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, writeFileSync } from 'node:fs';
import { volumeSvg } from '@kgx/shell';
import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { mark } from './mark.js';
import { join } from 'node:path';
import type { UiNode } from '@kgx/ir';
import { names, Startup, Volume } from './screen.js';
import { render } from './render.js';

const out = process.argv[2];
if (!out) throw new Error('Expected a build directory');
mkdirSync(out, { recursive: true });
const header = ['/* SPDX-License-Identifier: Apache-2.0 */'];
const images = new Map<string, Image>();
for (const name of names) {
  const source = volumeSvg(name);
  writeFileSync(join(out, name + '.svg'), source);
  images.set(name, await loadImage(Buffer.from(source)));
}
function emit(name: string, tree: UiNode) {
  const canvas = render(tree, images);
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
  const runs: string[] = [];
  for (let y = 0; y < height; y++) {
    const line = [];
    let offset = y * width * 4;
    for (let x = 0; x < width;) {
      const color = Buffer.from(data.buffer, data.byteOffset + offset, 3).toString('hex');
      let n = 1;
      while (
        n < 255 &&
        x + n < width &&
        data[offset] === data[offset + n * 4] &&
        data[offset + 1] === data[offset + n * 4 + 1] &&
        data[offset + 2] === data[offset + n * 4 + 2]
      )
        n++;
      line.push('0x' + n.toString(16) + color);
      x += n;
      offset += 4 * n;
    }
    runs.push(line.join(','));
  }
  header.push(
    'static const unsigned ' + name + '_data[]={' + runs.join(',\n') + '};',
    'static const Picture ' + name + '={' + width + ',' + height + ',' + name + '_data};',
  );
  writeFileSync(join(out, name + '.png'), canvas.toBuffer('image/png'));
}
emit('splash', Startup(0.06));
emit('base', Startup(0));
emit('complete', Startup(1));
for (const [i, name] of names.entries()) {
  emit('idle' + i, Volume(name, false));
  emit('active' + i, Volume(name, true));
}
header.push(
  'static const Picture *tiles[][2]={' +
    names.map((_, i) => '{&idle' + i + ',&active' + i + '}').join(',') +
    '};',
);
writeFileSync(join(out, 'screen.h'), header.join('\n') + '\n');
const badge = createCanvas(256, 256);
mark(badge.getContext('2d'), 256);
writeFileSync(join(out, 'yuzuos.png'), badge.toBuffer('image/png'));
const bar = createCanvas(398, 10);
const barCtx = bar.getContext('2d');
barCtx.beginPath();
barCtx.roundRect(0, 0, 398, 10, 5);
barCtx.fillStyle = '#f8f8fa';
barCtx.fill();
writeFileSync(join(out, 'bar.png'), bar.toBuffer('image/png'));

const preview = createCanvas(4 * 272, 332);
const ctx = preview.getContext('2d');
ctx.fillStyle = '#000';
ctx.fillRect(0, 0, preview.width, preview.height);
for (const [i, name] of names.entries()) {
  ctx.drawImage(render(Volume(name, false), images), 88, 4, 272, 332, i * 272, 0, 272, 332);
}
writeFileSync(join(out, 'disks.png'), preview.toBuffer('image/png'));
