/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SkyLightningBolt, SkyShootingStar, SkyStarPoint } from '../types.js';

/** Paints pinpoint twinkling stars, meteors, and fork lightning at full native resolution. */
export function drawCrispSkyDetails(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  starOpacity: number,
  stars: readonly SkyStarPoint[],
  shootingStar: SkyShootingStar,
  activeBolt: SkyLightningBolt | null,
): void {
  ctx.clearRect(0, 0, width, height);

  if (starOpacity > 0.01) {
    ctx.save();
    for (const s of stars) {
      const alpha =
        starOpacity * s.brightness * (0.58 + 0.42 * Math.sin(timeSec * s.freq + s.phase));
      if (alpha < 0.02) continue;
      const x = s.u * width;
      const y = s.v * height;
      const rgb =
        s.tint === 'warm' ? '255, 234, 202' : s.tint === 'cool' ? '206, 228, 255' : '242, 248, 255';
      if (s.halo) {
        const glow = ctx.createRadialGradient(x, y, 0.2, x, y, s.r * 3.4);
        glow.addColorStop(0, `rgba(${rgb}, ${(alpha * 0.42).toFixed(3)})`);
        glow.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, s.r * 3.4, 0, Math.PI * 2);
        ctx.fill();
        const sp = s.r * 2.8;
        ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.28).toFixed(3)})`;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(x - sp, y);
        ctx.lineTo(x + sp, y);
        ctx.moveTo(x, y - sp);
        ctx.lineTo(x, y + sp);
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (shootingStar.active) {
      const fade = Math.sin((shootingStar.age / 0.62) * Math.PI);
      const hx = shootingStar.u * width;
      const hy = shootingStar.v * height;
      const tx = (shootingStar.u - shootingStar.vu * 0.14) * width;
      const ty = (shootingStar.v - shootingStar.vv * 0.14) * height;
      const grad = ctx.createLinearGradient(hx, hy, tx, ty);
      grad.addColorStop(0, `rgba(255, 252, 244, ${(fade * 0.92 * starOpacity).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(180, 220, 255, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (activeBolt) {
    const alpha = Math.max(0, 1 - activeBolt.age / activeBolt.duration);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    activeBolt.segments.forEach(([u, v], idx) =>
      idx === 0 ? ctx.moveTo(u * width, v * height) : ctx.lineTo(u * width, v * height),
    );
    ctx.strokeStyle = `rgba(176, 212, 255, ${(alpha * 0.34).toFixed(3)})`;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = `rgba(242, 248, 255, ${(alpha * 0.94).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}
