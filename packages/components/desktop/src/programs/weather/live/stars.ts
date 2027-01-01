/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SkyLightningBolt, SkyShootingStar, SkyStarPoint } from '../types.js';

const TINTS: readonly (readonly [SkyStarPoint['tint'], string])[] = [
  ['white', '242, 248, 255'],
  ['warm', '255, 234, 202'],
  ['cool', '206, 228, 255'],
];

const ALPHA_BUCKETS = [0.22, 0.56, 0.9] as const;

/** Paints pinpoint twinkling stars, meteors, and fork lightning at full native resolution (batched). */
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
    // Batch twinkling stars into 3 tints x 3 alpha buckets (<= 9 paths instead of 240+ individual draw calls).
    for (const [tint, rgb] of TINTS) {
      for (let b = 0; b < ALPHA_BUCKETS.length; b += 1) {
        const minA = b === 0 ? 0.02 : b === 1 ? 0.38 : 0.72;
        const maxA = b === 0 ? 0.38 : b === 1 ? 0.72 : 2;
        const bucketAlpha = Math.min(1, ALPHA_BUCKETS[b]! * starOpacity);
        ctx.fillStyle = `rgba(${rgb}, ${bucketAlpha.toFixed(3)})`;
        ctx.beginPath();
        let any = false;
        for (const s of stars) {
          if (s.tint !== tint) continue;
          const a = s.brightness * (0.58 + 0.42 * Math.sin(timeSec * s.freq + s.phase));
          if (a < minA || a >= maxA) continue;
          const x = s.u * width;
          const y = s.v * height;
          ctx.moveTo(x + s.r, y);
          ctx.arc(x, y, s.r, 0, Math.PI * 2);
          any = true;
        }
        if (any) ctx.fill();
      }
    }

    // Batched soft halos + diffraction cross-sparkles for bright stars (zero per-frame gradient allocations).
    ctx.fillStyle = `rgba(226, 240, 255, ${(0.12 * starOpacity).toFixed(3)})`;
    ctx.beginPath();
    let anyHalo = false;
    for (const s of stars) {
      if (!s.halo) continue;
      const x = s.u * width;
      const y = s.v * height;
      const hr = s.r * 3.1;
      ctx.moveTo(x + hr, y);
      ctx.arc(x, y, hr, 0, Math.PI * 2);
      anyHalo = true;
    }
    if (anyHalo) ctx.fill();

    ctx.fillStyle = `rgba(242, 248, 255, ${(0.24 * starOpacity).toFixed(3)})`;
    ctx.beginPath();
    for (const s of stars) {
      if (!s.halo) continue;
      const x = s.u * width;
      const y = s.v * height;
      const hr = s.r * 1.75;
      ctx.moveTo(x + hr, y);
      ctx.arc(x, y, hr, 0, Math.PI * 2);
    }
    if (anyHalo) ctx.fill();

    ctx.strokeStyle = `rgba(235, 245, 255, ${(0.26 * starOpacity).toFixed(3)})`;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    for (const s of stars) {
      if (!s.halo) continue;
      const x = s.u * width;
      const y = s.v * height;
      const sp = s.r * 2.8;
      ctx.moveTo(x - sp, y);
      ctx.lineTo(x + sp, y);
      ctx.moveTo(x, y - sp);
      ctx.lineTo(x, y + sp);
    }
    if (anyHalo) ctx.stroke();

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
