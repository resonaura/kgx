/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodePng } from './png.js';
import { bytesToDataUrl } from './types.js';

export type CinemaScene = 'coastal' | 'orbital' | 'rain';

export interface CinemaClip {
  readonly scene: CinemaScene;
  readonly title: string;
  readonly duration: number;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
}

const MAGIC = 'YUZU_CLIP_V1\n';

export function encodeClip(clip: CinemaClip): Uint8Array {
  return new TextEncoder().encode(MAGIC + JSON.stringify(clip));
}

export function parseClip(bytes: Uint8Array): CinemaClip | null {
  if (bytes.length < MAGIC.length) return null;
  for (let i = 0; i < MAGIC.length; i += 1) {
    if (bytes[i] !== MAGIC.charCodeAt(i)) return null;
  }
  try {
    const raw: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(MAGIC.length)));
    if (typeof raw !== 'object' || raw === null) return null;
    const rec = raw as Record<string, unknown>;
    const scene = rec['scene'];
    if (scene !== 'coastal' && scene !== 'orbital' && scene !== 'rain') return null;
    const title = typeof rec['title'] === 'string' ? rec['title'] : 'Clip';
    const duration =
      typeof rec['duration'] === 'number' && rec['duration'] > 0 ? rec['duration'] : 12;
    const width = typeof rec['width'] === 'number' && rec['width'] > 0 ? rec['width'] : 960;
    const height = typeof rec['height'] === 'number' && rec['height'] > 0 ? rec['height'] : 540;
    const fps = typeof rec['fps'] === 'number' && rec['fps'] > 0 ? rec['fps'] : 30;
    return { scene, title, duration, width, height, fps };
  } catch {
    return null;
  }
}

/** Renders a live frame of a procedural cinema clip onto any 2D canvas context. */
export function renderClipFrame(
  ctx: CanvasRenderingContext2D,
  clip: CinemaClip,
  timeSec: number,
  width: number,
  height: number,
): void {
  const phase = ((timeSec % clip.duration) + clip.duration) % clip.duration;
  const p = phase / clip.duration;
  const tau = p * Math.PI * 2;
  ctx.save();

  if (clip.scene === 'coastal') {
    const horizon = height * 0.56;
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#13224a');
    sky.addColorStop(0.52, '#8b4d78');
    sky.addColorStop(1, '#ffad6a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, horizon);

    const sunX = width * (0.48 + Math.sin(tau) * 0.06);
    const sunY = horizon - height * (0.14 + Math.cos(tau) * 0.03);
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, width * 0.34);
    glow.addColorStop(0, 'rgba(255, 246, 212, 0.96)');
    glow.addColorStop(0.28, 'rgba(255, 192, 120, 0.48)');
    glow.addColorStop(1, 'rgba(255, 148, 92, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, horizon);

    // Drifting clouds
    for (let i = 0; i < 6; i += 1) {
      const cx = (((i * 0.21 + p * (0.35 + (i % 3) * 0.12)) % 1.3) - 0.15) * width;
      const cy = height * (0.14 + (i % 3) * 0.1);
      const rw = width * (0.14 + (i % 2) * 0.06);
      ctx.fillStyle = 'rgba(255, 224, 198, 0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, height * 0.028, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated ocean & shimmering reflection
    const sea = ctx.createLinearGradient(0, horizon, 0, height);
    sea.addColorStop(0, '#4d3a68');
    sea.addColorStop(0.45, '#1d274e');
    sea.addColorStop(1, '#0b1024');
    ctx.fillStyle = sea;
    ctx.fillRect(0, horizon, width, height - horizon);

    for (let row = 0; row < 28; row += 1) {
      const frac = row / 27;
      const y = horizon + frac * frac * (height - horizon);
      const sway = Math.sin(tau * 3 + row * 0.7) * (12 + frac * 24);
      const rw = (18 + frac * 110) * (0.7 + 0.3 * Math.sin(tau * 2 + row));
      ctx.fillStyle = `rgba(255, 212, 148, ${0.42 * (1 - frac * 0.55)})`;
      ctx.fillRect(sunX - rw / 2 + sway, y, rw, Math.max(1.5, 1.5 + frac * 2.5));
    }

    // Distant silhouette ridge
    ctx.fillStyle = '#181832';
    ctx.beginPath();
    ctx.moveTo(0, horizon + 2);
    for (let x = 0; x <= width; x += Math.max(8, width / 40)) {
      const u = x / width;
      const h = (Math.sin(u * 6.5 + 0.8) * 0.5 + 0.5) * height * 0.065 * Math.sin(u * Math.PI);
      ctx.lineTo(x, horizon - h);
    }
    ctx.lineTo(width, horizon + 2);
    ctx.closePath();
    ctx.fill();
  } else if (clip.scene === 'orbital') {
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      10,
      width * 0.5,
      height * 0.5,
      width * 0.72,
    );
    bg.addColorStop(0, '#1e2742');
    bg.addColorStop(0.55, '#0e1324');
    bg.addColorStop(1, '#060811');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle studio rings
    ctx.strokeStyle = 'rgba(130, 184, 255, 0.14)';
    ctx.lineWidth = Math.max(1, width * 0.002);
    for (let ring = 1; ring <= 3; ring += 1) {
      ctx.beginPath();
      ctx.ellipse(
        width * 0.5,
        height * 0.5,
        width * 0.12 * ring,
        height * 0.09 * ring,
        tau * 0.25 * (ring % 2 === 0 ? -1 : 1),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }

    // Orbiting Liquid Glass spheres
    const orbs = [
      { rad: 0.14, distX: 0.24, distY: 0.16, speed: 1, offset: 0, hue: [92, 184, 255] },
      { rad: 0.1, distX: 0.3, distY: 0.2, speed: -1, offset: 2.1, hue: [255, 132, 186] },
      { rad: 0.08, distX: 0.19, distY: 0.24, speed: 2, offset: 4.0, hue: [120, 245, 212] },
      { rad: 0.165, distX: 0.03, distY: 0.02, speed: 1, offset: 1.0, hue: [188, 214, 255] },
    ] as const;
    for (const orb of orbs) {
      const a = tau * orb.speed + orb.offset;
      const cx = width * (0.5 + Math.cos(a) * orb.distX);
      const cy = height * (0.5 + Math.sin(a) * orb.distY);
      const r = Math.min(width, height) * orb.rad;
      const [cr, cg, cb] = orb.hue;
      const g = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.32, r * 0.08, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.92)');
      g.addColorStop(0.32, `rgba(${cr},${cg},${cb},0.65)`);
      g.addColorStop(
        0.85,
        `rgba(${Math.round(cr * 0.25)},${Math.round(cg * 0.25)},${Math.round(cb * 0.4)},0.48)`,
      );
      g.addColorStop(1, 'rgba(255,255,255,0.22)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = Math.max(1, r * 0.03);
      ctx.stroke();
    }
  } else {
    // rain: nocturnal bokeh & sliding glass raindrops
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#090d1c');
    bg.addColorStop(0.6, '#17132f');
    bg.addColorStop(1, '#0c0b1a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const lights: readonly (readonly [number, number, number, string])[] = [
      [0.18, 0.36, 0.12, 'rgba(255, 76, 146, 0.45)'],
      [0.44, 0.28, 0.15, 'rgba(64, 212, 255, 0.42)'],
      [0.72, 0.42, 0.14, 'rgba(255, 186, 78, 0.46)'],
      [0.32, 0.64, 0.11, 'rgba(154, 102, 255, 0.38)'],
      [0.84, 0.62, 0.1, 'rgba(72, 240, 198, 0.36)'],
      [0.58, 0.72, 0.12, 'rgba(255, 96, 108, 0.35)'],
    ];
    for (let i = 0; i < lights.length; i += 1) {
      const [lx, ly, lr, color] = lights[i]!;
      const pulse = 0.88 + 0.12 * Math.sin(tau * 2 + i * 1.4);
      const cx = width * (lx + Math.sin(tau + i) * 0.015);
      const cy = height * ly;
      const r = Math.min(width, height) * lr * pulse;
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Raindrop streaks
    ctx.lineCap = 'round';
    for (let i = 0; i < 42; i += 1) {
      const seed = (i * 73.13) % 1;
      const x = (seed * 1.12 - 0.06 + Math.sin(i * 3.1) * 0.01) * width;
      const speed = 0.65 + (i % 5) * 0.25;
      const y = (((i * 0.19 + p * speed * 3) % 1.2) - 0.1) * height;
      const len = height * (0.04 + (i % 4) * 0.025);
      ctx.strokeStyle = 'rgba(220, 238, 255, 0.35)';
      ctx.lineWidth = Math.max(1, width * 0.0022);
      ctx.beginPath();
      ctx.moveTo(x, y - len);
      ctx.lineTo(x, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(240, 248, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.5, width * 0.0038), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Deterministic pixel thumbnail for a cinema clip (works without DOM canvas in tests / Node). */
export function renderClipPosterDataUrl(clip: CinemaClip, width = 200, height = 128): string {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      renderClipFrame(ctx, clip, clip.duration * 0.28, width, height);
      try {
        const url = canvas.toDataURL('image/png');
        if (url.startsWith('data:image/png;base64,')) return url;
      } catch {
        // Fall through to pure-TS pixel poster below.
      }
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const v = y / Math.max(1, height - 1);
    for (let x = 0; x < width; x += 1) {
      const u = x / Math.max(1, width - 1);
      const at = (y * width + x) * 4;
      if (clip.scene === 'coastal') {
        const glow = Math.exp(-Math.hypot(u - 0.5, v - 0.44) * 5);
        rgba[at] = Math.min(255, Math.round(32 + v * 120 + glow * 160));
        rgba[at + 1] = Math.min(255, Math.round(40 + v * 70 + glow * 120));
        rgba[at + 2] = Math.min(255, Math.round(92 + (1 - v) * 80));
      } else if (clip.scene === 'orbital') {
        const orb = Math.exp(-Math.hypot(u - 0.52, v - 0.5) * 6);
        rgba[at] = Math.min(255, Math.round(16 + orb * 145));
        rgba[at + 1] = Math.min(255, Math.round(22 + orb * 190));
        rgba[at + 2] = Math.min(255, Math.round(44 + orb * 210));
      } else {
        const b1 = Math.exp(-Math.hypot(u - 0.3, v - 0.4) * 7);
        const b2 = Math.exp(-Math.hypot(u - 0.72, v - 0.48) * 7);
        rgba[at] = Math.min(255, Math.round(14 + b1 * 210 + b2 * 220));
        rgba[at + 1] = Math.min(255, Math.round(16 + b1 * 70 + b2 * 160));
        rgba[at + 2] = Math.min(255, Math.round(38 + b1 * 140 + b2 * 60));
      }
      rgba[at + 3] = 255;
    }
  }
  return bytesToDataUrl(encodePng(rgba, width, height), 'image/png');
}
