/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Path2D, type SKRSContext2D } from '@napi-rs/canvas';
import { YuzuLogo } from '@kgx/shell';

export function mark(
  ctx: SKRSContext2D,
  side: number,
  ink: SKRSContext2D['fillStyle'] = '#fff',
): void {
  const { paths, circles } = YuzuLogo({ color: '#fff' }).props;
  ctx.save();
  ctx.scale(side / 1024, side / 1024);
  ctx.fillStyle = ink;
  for (const path of paths) ctx.fill(new Path2D(path.d));
  for (const { cx, cy, r } of circles) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
