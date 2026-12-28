/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  CameraEffectConfig,
  PresenterOverlayState,
  VirtualBackgroundSpec,
} from '../media-types.js';

/** The part of a `vw`×`vh` picture that covers `w`×`h` without stretching it. */
export function coverCrop(
  vw: number,
  vh: number,
  w: number,
  h: number,
  zoom = 1,
  cx = 0.5,
  cy = 0.5,
): { readonly sx: number; readonly sy: number; readonly sw: number; readonly sh: number } {
  const fit = Math.min(vw / w, vh / h) / zoom;
  const sw = w * fit;
  const sh = h * fit;
  return {
    sx: Math.max(0, Math.min(vw - sw, cx * vw - sw / 2)),
    sy: Math.max(0, Math.min(vh - sh, cy * vh - sh / 2)),
    sw,
    sh,
  };
}

export function drawVirtualBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bg: VirtualBackgroundSpec,
  imageCache: Map<string, HTMLImageElement>,
): void {
  if (bg.kind === 'solid') {
    ctx.fillStyle = bg.value || '#1e2430';
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (bg.kind === 'gradient' || bg.kind === 'curated') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, bg.value || '#162447');
    grad.addColorStop(1, bg.secondary || '#1f6f78');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    if (bg.kind === 'curated') {
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.35, 10, w * 0.5, h * 0.5, w * 0.6);
      glow.addColorStop(0, 'rgba(255,255,255,0.16)');
      glow.addColorStop(1, 'rgba(0,0,0,0.22)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
    }
    return;
  }
  if (bg.kind === 'custom' && bg.value) {
    let img = imageCache.get(bg.value);
    if (!img && typeof Image !== 'undefined') {
      img = new Image();
      img.src = bg.value;
      imageCache.set(bg.value, img);
    }
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, 0, 0, w, h);
      return;
    }
  }
  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, w, h);
}

export function drawSimulatedStudioFeed(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fx: CameraEffectConfig,
  tSec: number,
  imageCache: Map<string, HTMLImageElement>,
): void {
  // The figure was drawn for a picture 150 high.
  const unit = h / 150;
  if (fx.background.kind !== 'none') {
    drawVirtualBackground(ctx, w, h, fx.background, imageCache);
  } else {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#1e2536');
    bg.addColorStop(1, '#111622');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.fillStyle = fx.portrait
      ? `rgba(140, 185, 255, ${0.14 + fx.portraitBlur * 0.14})`
      : 'rgba(140, 185, 255, 0.08)';
    const r = (fx.portrait ? 16 + fx.portraitBlur * 28 : 10) * unit;
    for (const [bx, by] of [
      [0.18, 0.25],
      [0.82, 0.28],
      [0.76, 0.65],
    ] as const) {
      ctx.beginPath();
      ctx.arc(w * bx, h * by, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (fx.studioLight) {
    ctx.fillStyle = `rgba(8, 12, 24, ${0.22 + fx.studioLightIntensity * 0.35})`;
    ctx.fillRect(0, 0, w, h);
  }

  const zoom = fx.centerStage ? 1.18 + Math.sin(tSec * 0.8) * 0.04 : fx.framing.zoom;
  const cx = w * (0.5 + (fx.centerStage ? Math.sin(tSec * 0.6) * 0.04 : fx.framing.panX));
  const cy = h * (0.56 + (fx.centerStage ? 0 : fx.framing.panY));

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoom * unit, zoom * unit);
  if (fx.studioLight) {
    const key = ctx.createRadialGradient(0, -18, 6, 0, -10, 82);
    key.addColorStop(0, `rgba(255, 244, 224, ${0.28 + fx.studioLightIntensity * 0.35})`);
    key.addColorStop(1, 'rgba(255, 244, 224, 0)');
    ctx.fillStyle = key;
    ctx.beginPath();
    ctx.arc(0, -14, 82, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = fx.studioLight ? '#3f4c6b' : '#2e3850';
  ctx.beginPath();
  ctx.ellipse(0, 48, 56, 36, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = fx.studioLight ? '#e8c4a6' : '#c9a68c';
  ctx.beginPath();
  ctx.arc(0, -10, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawSegmentedForeground(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  w: number,
  h: number,
  fx: CameraEffectConfig,
  mask: Float32Array | null,
): void {
  ctx.save();
  if (fx.studioLight) {
    ctx.filter = `brightness(${(1.04 + fx.studioLightIntensity * 0.14).toFixed(2)}) contrast(1.04)`;
  }
  if (mask && mask.length === 256 * 256) {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    if (octx) {
      octx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
      const img = octx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let y = 0; y < h; y += 1) {
        const my = Math.min(255, Math.floor(((sy + (y / h) * sh) / video.videoHeight) * 256));
        for (let x = 0; x < w; x += 1) {
          const mx = Math.min(255, Math.floor(((sx + (x / w) * sw) / video.videoWidth) * 256));
          const a = mask[my * 256 + mx] ?? 0;
          const soft = Math.max(0, Math.min(1, (a - 0.35) / 0.35));
          d[(y * w + x) * 4 + 3] = Math.round(soft * 255);
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.drawImage(off, 0, 0);
    }
  } else {
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.56, w * 0.3, h * 0.44, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
  }
  ctx.restore();
}

export function drawPresenterLargeScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  presenter: PresenterOverlayState,
  screenVid: HTMLVideoElement | null,
  drawPresenterForeground: () => void,
): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#141724');
  grad.addColorStop(1, '#261b3a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const pad = presenter.fillBackground ? 0 : 12;
  const sw = presenter.fillBackground ? w : w * 0.64;
  const sh = presenter.fillBackground ? h : h - pad * 2;
  const sx = presenter.fillBackground ? 0 : presenter.swapSide ? w - sw - pad : pad;
  const sy = pad;

  ctx.save();
  ctx.fillStyle = '#202638';
  ctx.fillRect(sx, sy, sw, sh);
  if (screenVid) {
    ctx.drawImage(screenVid, sx, sy, sw, sh);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(sx + 8, sy + 8, sw - 16, 16);
    ctx.fillStyle = 'rgba(130,170,255,0.22)';
    ctx.fillRect(sx + 8, sy + 30, (sw - 22) * 0.45, sh - 38);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(sx + 14 + (sw - 22) * 0.45, sy + 30, (sw - 22) * 0.55, sh - 38);
  }
  ctx.restore();

  const pxPos = presenter.swapSide ? w * 0.28 : w * 0.72;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(pxPos, h * 0.66, w * 0.22, h * 0.38, 0, 0, Math.PI * 2);
  ctx.clip();
  drawPresenterForeground();
  ctx.restore();
}
