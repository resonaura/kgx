/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactionKind, VirtualBackgroundSpec } from './media-types.js';

export interface NormalizedBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CenterStageSpringState {
  readonly cx: number;
  readonly cy: number;
  readonly zoom: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
}

export const INITIAL_CENTER_STAGE: CenterStageSpringState = {
  cx: 0.5,
  cy: 0.5,
  zoom: 1,
  vx: 0,
  vy: 0,
  vz: 0,
};

/**
 * Computes Center Stage target framing from 0, 1, or 2+ detected face boxes (`yunet.onnx`):
 * - 1 face: smoothly zooms in (`1.35x..1.75x`) keeping the subject centered
 * - 2+ faces: automatically widens framing to encompass all faces with breathing margin
 * - 0 faces: smoothly eases back to neutral `1.0x` center
 */
export function targetCenterStageFrame(faces: readonly NormalizedBox[]): {
  readonly cx: number;
  readonly cy: number;
  readonly zoom: number;
} {
  if (faces.length === 0) return { cx: 0.5, cy: 0.5, zoom: 1 };

  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const f of faces) {
    minX = Math.min(minX, f.x);
    minY = Math.min(minY, f.y);
    maxX = Math.max(maxX, f.x + f.width);
    maxY = Math.max(maxY, f.y + f.height);
  }

  const spanW = Math.max(0.08, maxX - minX);
  const spanH = Math.max(0.08, maxY - minY);
  const cx = Math.max(0.15, Math.min(0.85, (minX + maxX) / 2));
  const cy = Math.max(0.18, Math.min(0.82, (minY + maxY) / 2));

  // Single face frames tighter; multiple faces widen cleanly to fit the whole group.
  const desiredFill = faces.length > 1 ? 0.62 : 0.34;
  const maxSpan = Math.max(spanW, spanH * 1.15);
  const rawZoom = desiredFill / Math.max(0.14, maxSpan);
  const maxZoom = faces.length > 1 ? 1.38 : 1.85;
  const zoom = Math.max(1, Math.min(maxZoom, rawZoom));
  return { cx, cy, zoom };
}

/** Advances Center Stage crop using critically damped spring interpolation (no overshoot). */
export function stepCenterStageSpring(
  current: CenterStageSpringState,
  target: { readonly cx: number; readonly cy: number; readonly zoom: number },
  dtSec: number,
  omega = 6.5,
): CenterStageSpringState {
  const dt = Math.max(0.001, Math.min(0.1, dtSec));
  const stepAxis = (x: number, v: number, goal: number): readonly [number, number] => {
    const d = x - goal;
    const exp = Math.exp(-omega * dt);
    const nextX = goal + (d + (v + omega * d) * dt) * exp;
    const nextV = (v - omega * (v + omega * d) * dt) * exp;
    return [nextX, nextV];
  };
  const [cx, vx] = stepAxis(current.cx, current.vx, target.cx);
  const [cy, vy] = stepAxis(current.cy, current.vy, target.cy);
  const [zoom, vz] = stepAxis(current.zoom, current.vz, target.zoom);
  return {
    cx: Math.max(0.1, Math.min(0.9, cx)),
    cy: Math.max(0.1, Math.min(0.9, cy)),
    zoom: Math.max(1, Math.min(2, zoom)),
    vx,
    vy,
    vz,
  };
}

export interface HandKeypoint {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

export interface DetectedHand {
  /** 21 MediaPipe hand landmarks (`0 = wrist`, `4 = thumb tip`, `8 = index tip`, `12 = middle tip`, `16 = ring tip`, `20 = pinky tip`). */
  readonly landmarks: readonly HandKeypoint[];
  readonly handedness?: 'left' | 'right';
}

function dist2(a: HandKeypoint, b: HandKeypoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function fingerExtended(
  hand: readonly HandKeypoint[],
  mcp: number,
  pip: number,
  tip: number,
): boolean {
  const wrist = hand[0];
  const m = hand[mcp];
  const p = hand[pip];
  const t = hand[tip];
  if (!wrist || !m || !p || !t) return false;
  return dist2(wrist, t) > dist2(wrist, p) * 1.12 && dist2(wrist, t) > dist2(wrist, m) * 1.25;
}

/**
 * Classifies 21-keypoint MediaPipe hand pose(s) into macOS Reactions:
 * - Single hand: `thumbs-up`, `thumbs-down`, `balloons` (peace ✌️), `lasers` (rock 🤘)
 * - Two hands: `heart` (🫶), `fireworks` (two thumbs up), `rain` (two thumbs down), `confetti` (two peace)
 */
export function classifyHandGestures(hands: readonly DetectedHand[]): ReactionKind | null {
  if (hands.length === 0) return null;

  const singleGestures: ('thumbs-up' | 'thumbs-down' | 'peace' | 'rock' | 'open' | 'other')[] = [];

  for (const h of hands) {
    const lm = h.landmarks;
    if (lm.length < 21) continue;
    const wrist = lm[0]!;
    const thumbTip = lm[4]!;
    const thumbIp = lm[3]!;
    const indexMcp = lm[5]!;
    const idx = fingerExtended(lm, 5, 6, 8);
    const mid = fingerExtended(lm, 9, 10, 12);
    const ring = fingerExtended(lm, 13, 14, 16);
    const pinky = fingerExtended(lm, 17, 18, 20);
    const thumbOut = dist2(thumbTip, indexMcp) > dist2(thumbIp, indexMcp) * 1.05;

    if (thumbOut && !idx && !mid && !ring && !pinky) {
      if (thumbTip.y < wrist.y - 0.04) singleGestures.push('thumbs-up');
      else if (thumbTip.y > wrist.y + 0.04) singleGestures.push('thumbs-down');
      else singleGestures.push('other');
    } else if (idx && mid && !ring && !pinky) {
      singleGestures.push('peace');
    } else if (idx && !mid && !ring && pinky) {
      singleGestures.push('rock');
    } else {
      singleGestures.push('other');
    }
  }

  if (hands.length >= 2) {
    const a = hands[0]!.landmarks;
    const b = hands[1]!.landmarks;
    if (a.length >= 21 && b.length >= 21) {
      // Two-hand Heart 🫶: index tips close at top, thumb tips close below.
      const indexClose = dist2(a[8]!, b[8]!) < 0.14;
      const thumbClose = dist2(a[4]!, b[4]!) < 0.14;
      const heartShape = indexClose && thumbClose && a[8]!.y < a[4]!.y && b[8]!.y < b[4]!.y;
      if (heartShape) return 'heart';
    }
    const g0 = singleGestures[0];
    const g1 = singleGestures[1];
    if (g0 === 'thumbs-up' && g1 === 'thumbs-up') return 'fireworks';
    if (g0 === 'thumbs-down' && g1 === 'thumbs-down') return 'rain';
    if (g0 === 'peace' && g1 === 'peace') return 'confetti';
  }

  const first = singleGestures[0];
  if (first === 'thumbs-up') return 'thumbs-up';
  if (first === 'thumbs-down') return 'thumbs-down';
  if (first === 'peace') return 'balloons';
  if (first === 'rock') return 'lasers';
  return null;
}

/** Converts Edge Light temperature slider (`0 = 2700K warm`, `1 = 6500K cool`) to RGB tuple. */
export function edgeLightRgb(temperature: number): readonly [number, number, number] {
  const t = Math.max(0, Math.min(1, temperature));
  const lerp = (a: number, b: number, u: number) => Math.round(a + (b - a) * u);
  if (t < 0.5) {
    const u = t * 2;
    return [255, lerp(214, 248, u), lerp(164, 238, u)];
  }
  const u = (t - 0.5) * 2;
  return [lerp(255, 214, u), lerp(248, 236, u), lerp(238, 255, u)];
}

/**
 * Computes Edge Light opacity multiplier (0.06..1.0) at a given screen point `(px, py)`
 * when the cursor is at `(cx, cy)` so light smoothly recedes near the pointer.
 */
export function edgeLightPointerAttenuation(
  px: number,
  py: number,
  cx: number,
  cy: number,
  radiusPx = 170,
): number {
  const dist = Math.hypot(px - cx, py - cy);
  const lo = radiusPx * 0.28;
  if (dist <= lo) return 0.06;
  if (dist >= radiusPx) return 1;
  const t = (dist - lo) / (radiusPx - lo);
  const smooth = t * t * (3 - 2 * t);
  return 0.06 + 0.94 * smooth;
}

export const BUILTIN_VIRTUAL_BACKGROUNDS: readonly VirtualBackgroundSpec[] = [
  { kind: 'none', id: 'none', label: 'None', value: '' },
  { kind: 'solid', id: 'solid-slate', label: 'Slate', value: '#1e2430' },
  { kind: 'solid', id: 'solid-sand', label: 'Warm Sand', value: '#d8cbb8' },
  { kind: 'solid', id: 'solid-sage', label: 'Sage', value: '#2a4037' },
  { kind: 'gradient', id: 'grad-aurora', label: 'Aurora', value: '#162447', secondary: '#1f6f78' },
  {
    kind: 'gradient',
    id: 'grad-sunset',
    label: 'Pacific Dusk',
    value: '#2b1b3d',
    secondary: '#c85a53',
  },
  {
    kind: 'curated',
    id: 'curated-studio',
    label: 'Soft Studio',
    value: '#1c1f26',
    secondary: '#363d4d',
  },
  {
    kind: 'curated',
    id: 'curated-loft',
    label: 'Daylight Loft',
    value: '#e9e4dc',
    secondary: '#c9bfb2',
  },
];

/** Renders smooth animated macOS-style particle bursts for all 8 Reactions onto a 2D canvas. */
export function drawReactionOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  kind: ReactionKind,
  progress: number,
): void {
  const p = Math.max(0, Math.min(1, progress));
  const fade = p < 0.15 ? p / 0.15 : p > 0.78 ? (1 - p) / 0.22 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fade));

  if (kind === 'lasers') {
    const colors = ['#ff3b6b', '#30d158', '#0a84ff', '#bf5af2', '#ffd60a'];
    for (let i = 0; i < 10; i += 1) {
      const angle = (i - 4.5) * 0.22 + Math.sin(p * Math.PI * 3 + i) * 0.35;
      ctx.strokeStyle = colors[i % colors.length]!;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(width * 0.5, height * 1.05);
      ctx.lineTo(width * 0.5 + Math.sin(angle) * width, height - Math.cos(angle) * height * 1.4);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'rain') {
    ctx.strokeStyle = 'rgba(155, 205, 255, 0.85)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 42; i += 1) {
      const seed = (i * 73.13) % 1;
      const x = ((seed + p * 0.12) % 1) * width;
      const y = (((i * 0.19 + p * 2.1) % 1.2) - 0.1) * height;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 16);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (kind === 'fireworks') {
    const bursts = [
      { cx: width * 0.28, cy: height * 0.32, color: '#ff453a' },
      { cx: width * 0.72, cy: height * 0.28, color: '#ffd60a' },
      { cx: width * 0.52, cy: height * 0.22, color: '#64d2ff' },
    ];
    for (const b of bursts) {
      const r = p * Math.min(width, height) * 0.36;
      ctx.fillStyle = b.color;
      for (let i = 0; i < 18; i += 1) {
        const a = (i / 18) * Math.PI * 2;
        const x = b.cx + Math.cos(a) * r;
        const y = b.cy + Math.sin(a) * r + p * p * 24;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.5, 4 * (1 - p)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (kind === 'confetti') {
    const colors = ['#ff375f', '#ffd60a', '#30d158', '#0a84ff', '#bf5af2', '#ff9f0a'];
    for (let i = 0; i < 36; i += 1) {
      const x = (((i * 37) % 100) / 100) * width + Math.sin(p * 8 + i) * 14;
      const y = (((i * 0.17 + p * 1.4) % 1.2) - 0.1) * height;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p * 6 + i);
      ctx.fillStyle = colors[i % colors.length]!;
      ctx.fillRect(-4, -2.5, 8, 5);
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  const glyph =
    kind === 'heart' ? '❤️' : kind === 'thumbs-up' ? '👍' : kind === 'thumbs-down' ? '👎' : '🎈';
  const count = kind === 'balloons' ? 9 : 7;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < count; i += 1) {
    const spread = (i + 0.5) / count;
    const x = width * (0.15 + spread * 0.7) + Math.sin(p * 5 + i * 1.3) * 14;
    const y = height * (1.05 - p * 1.15 - (i % 3) * 0.08);
    const size = Math.round(22 + (i % 3) * 6);
    ctx.font = `${size}px sans-serif`;
    ctx.fillText(glyph, x, y);
  }
  ctx.restore();
}
