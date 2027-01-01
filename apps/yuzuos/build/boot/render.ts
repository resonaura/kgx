/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createCanvas, Path2D, type SKRSContext2D } from '@napi-rs/canvas';
import type { UiNode, LengthValue } from '@kgx/ir';
import { mark } from './mark.js';
import type { Image } from '@napi-rs/canvas';

function fill(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

function length(value: LengthValue | undefined): number {
  if (value?.unit !== 'px') throw new Error('The firmware renderer requires pixel lengths');
  return value.value;
}

/** Lower the small, fixed KGX tree at build time. No font or JS engine in firmware. */
export function render(root: UiNode, images?: ReadonlyMap<string, Image>) {
  const width = length(root.style.layout?.width),
    height = length(root.style.layout?.height);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  if (root.props.selected) {
    fill(ctx, 104, 32, 240, 240, 47, '#454545');
    fill(ctx, 106, 34, 236, 236, 45, '#282828');
  }
  for (const node of root.children) {
    const spec = node.style.layout;
    const w = length(spec?.width),
      h = length(spec?.height);
    ctx.save();
    ctx.translate((width - w) / 2, length(spec?.inset?.top));
    if (node.kind === 'text') {
      ctx.font = '500 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.fillText(node.props.text ?? '', w / 2, 33);
    } else if (node.kind === 'progress') {
      fill(ctx, 0, 0, w, h, h / 2, '#474749');
      const done = Math.round(w * (node.props.progress ?? 0));
      if (done) fill(ctx, 0, 0, done, h, h / 2, '#f8f8fa');
    } else if (node.props.src === 'Yuzu') mark(ctx, w);
    else if (node.props.src === 'enter') {
      fill(ctx, 0, 0, w, h, w / 2, '#ededed');
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#181818';
      ctx.stroke(new Path2D('M31 46 V16 M17 30 L31 16 L45 30'));
    } else {
      const image = images?.get(node.props.src ?? '');
      if (!image) throw new Error('Missing volume icon');
      ctx.drawImage(image, 0, 0, w, h);
    }
    ctx.restore();
  }
  return canvas;
}
