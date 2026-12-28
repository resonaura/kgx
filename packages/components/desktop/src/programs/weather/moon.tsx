/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, rgba } from '@kgx/ir';
import { Box, Canvas, Image } from '@kgx/ui';
import type { Rgb } from './palette.js';
import type { WeatherSceneKind } from './types.js';
import { useTranslation } from '../../locale/i18n.js';

export interface MoonTint {
  /** Multiply color applied across the monochrome NASA LRO photograph. */
  readonly lit: Rgb;
  /** Multiply tint intensity (0..1) preserving dark maria and crisp crater highlights. */
  readonly strength: number;
  /** Subtle atmospheric rim scatter tint along the sunlit lunar edge. */
  readonly rim: Rgb;
  /** Earthshine / sky-scatter color for the unlit hemisphere. */
  readonly shadow: Rgb;
  /** Shadow opacity on the unlit hemisphere (lower in daytime skies). */
  readonly shadowOpacity: number;
}

const SCENE_MOON_TINTS: Readonly<Record<WeatherSceneKind, MoonTint>> = {
  'clear-day': {
    lit: [164, 208, 250],
    strength: 0.38,
    rim: [212, 236, 255],
    shadow: [50, 116, 190],
    shadowOpacity: 0.52,
  },
  'partly-cloudy-day': {
    lit: [176, 212, 248],
    strength: 0.32,
    rim: [216, 238, 255],
    shadow: [44, 88, 146],
    shadowOpacity: 0.58,
  },
  sunset: {
    lit: [246, 198, 148],
    strength: 0.36,
    rim: [255, 226, 184],
    shadow: [34, 24, 48],
    shadowOpacity: 0.72,
  },
  'clear-night': {
    lit: [192, 214, 246],
    strength: 0.18,
    rim: [220, 236, 255],
    shadow: [14, 22, 40],
    shadowOpacity: 0.76,
  },
  'partly-cloudy-night': {
    lit: [186, 210, 242],
    strength: 0.22,
    rim: [216, 234, 254],
    shadow: [16, 26, 44],
    shadowOpacity: 0.74,
  },
  overcast: {
    lit: [190, 206, 224],
    strength: 0.22,
    rim: [216, 228, 242],
    shadow: [26, 35, 48],
    shadowOpacity: 0.72,
  },
  fog: {
    lit: [200, 216, 232],
    strength: 0.22,
    rim: [226, 236, 246],
    shadow: [36, 46, 60],
    shadowOpacity: 0.66,
  },
  drizzle: {
    lit: [168, 204, 242],
    strength: 0.26,
    rim: [202, 228, 250],
    shadow: [18, 30, 46],
    shadowOpacity: 0.74,
  },
  rain: {
    lit: [158, 200, 244],
    strength: 0.28,
    rim: [194, 226, 252],
    shadow: [16, 28, 44],
    shadowOpacity: 0.75,
  },
  'heavy-rain': {
    lit: [148, 192, 238],
    strength: 0.32,
    rim: [186, 220, 250],
    shadow: [14, 24, 40],
    shadowOpacity: 0.77,
  },
  thunderstorm: {
    lit: [172, 182, 240],
    strength: 0.3,
    rim: [204, 212, 250],
    shadow: [16, 20, 40],
    shadowOpacity: 0.77,
  },
  snow: {
    lit: [192, 224, 248],
    strength: 0.24,
    rim: [222, 242, 255],
    shadow: [30, 44, 60],
    shadowOpacity: 0.7,
  },
  sleet: {
    lit: [174, 210, 242],
    strength: 0.26,
    rim: [208, 234, 252],
    shadow: [22, 34, 50],
    shadowOpacity: 0.73,
  },
};

export function moonTintForScene(scene: WeatherSceneKind): MoonTint {
  return SCENE_MOON_TINTS[scene];
}

/**
 * Orthographic 256×256 near-side projection derived from NASA's Public Domain CGI Moon Kit
 * (SVS ID 4720: LROC Wide Angle Camera natural color + LOLA elevation relief).
 * See packages/components/desktop/THIRD_PARTY_NOTICES.md.
 */
export const NASA_MOON_DATA_URL =
  'data:image/jpeg;base64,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';

let cachedMoonImage: HTMLImageElement | null = null;
let moonImageReady = false;
const moonWaiters = new Set<() => void>();

function useDecodedMoonImage(): HTMLImageElement | null {
  const [ready, setReady] = React.useState(moonImageReady);

  React.useEffect(() => {
    if (moonImageReady) {
      setReady(true);
      return undefined;
    }
    if (typeof window === 'undefined' || typeof window.Image !== 'function') return undefined;
    const onReady = (): void => setReady(true);
    moonWaiters.add(onReady);
    if (!cachedMoonImage) {
      const img = new window.Image();
      img.onload = () => {
        moonImageReady = true;
        for (const fn of moonWaiters) fn();
        moonWaiters.clear();
      };
      img.src = NASA_MOON_DATA_URL;
      cachedMoonImage = img;
    } else if (cachedMoonImage.complete && cachedMoonImage.naturalWidth > 0) {
      moonImageReady = true;
      setReady(true);
    }
    return () => {
      moonWaiters.delete(onReady);
    };
  }, []);

  return ready ? cachedMoonImage : null;
}

/**
 * Renders the full multiply-tinted NASA LRO lunar sphere + 3D phase shadow into a Canvas2D context,
 * preserving full crater contrast while applying rich atmospheric color grading.
 */
export function drawTintedMoon(
  ctx: CanvasRenderingContext2D,
  moonImage: CanvasImageSource,
  width: number,
  height: number,
  phase: number,
  rotationDeg: number,
  tint: MoonTint = SCENE_MOON_TINTS['clear-night'],
): void {
  const w = Math.max(32, Math.round(width));
  const h = Math.max(32, Math.round(height));
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(cx, cy);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.translate(-cx, -cy);
  ctx.drawImage(moonImage, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const phi = phase * Math.PI * 2;
  const lx = Math.sin(phi);
  const ly = -0.06;
  const lz = -Math.cos(phi);
  const len = Math.hypot(lx, ly, lz) || 1;
  const sx = lx / len;
  const sy = ly / len;
  const sz = lz / len;
  const nonFull = sz > 0 ? Math.min(1, Math.hypot(sx, sy)) : 1;
  const halfWidth = 0.08 + 0.3 * nonFull;
  const invSpan = 1 / (2 * halfWidth);
  const rotRad = (-rotationDeg * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const [mr, mg, mb] = tint.lit;
  const mA = tint.strength;
  const [rr, rg, rb] = tint.rim;
  const [sr, sg, sb] = tint.shadow;
  const sA = tint.shadowOpacity;
  const boost = 1 + mA * 0.14;
  const mid = 166;
  const contrast = 0.7;

  let idx = 0;
  for (let py = 0; py < h; py++) {
    for (let px0 = 0; px0 < w; px0++) {
      const mx0 = (px0 + 0.5 - cx) / r;
      const my0 = (py + 0.5 - cy) / r;
      const r2 = mx0 * mx0 + my0 * my0;
      const edgePx = (1 - Math.sqrt(r2)) * r;
      if (edgePx <= 0) {
        data[idx + 3] = 0;
        idx += 4;
        continue;
      }
      const mz = Math.sqrt(Math.max(0, 1 - r2));
      const mx = mx0 * cosR - my0 * sinR;
      const my = mx0 * sinR + my0 * cosR;
      const ndotl = mx * sx + my * sy + mz * sz;
      const t = Math.max(0, Math.min(1, (ndotl + halfWidth) * invSpan));
      const smooth = t * t * (3 - 2 * t);
      const lit = 0.7 * smooth + 0.3 * t;

      // Soften photographic micro-contrast so maria stay silky rather than harsh black-and-white.
      const bR = mid + (data[idx]! - mid) * contrast;
      const bG = mid + (data[idx + 1]! - mid) * contrast;
      const bB = mid + (data[idx + 2]! - mid) * contrast;

      // Restrained photographic multiply color grade + delicate atmospheric limb scatter.
      let tr = Math.min(255, (bR + ((bR * mr) / 255 - bR) * mA) * boost);
      let tg = Math.min(255, (bG + ((bG * mg) / 255 - bG) * mA) * boost);
      let tb = Math.min(255, (bB + ((bB * mb) / 255 - bB) * mA) * boost);

      const rim = Math.pow(1 - mz, 2.4) * lit * 0.16;
      tr += (rr - tr) * rim;
      tg += (rg - tg) * rim;
      tb += (rb - tb) * rim;

      const sh = (1 - lit) * sA;
      data[idx] = Math.min(255, Math.max(0, Math.round(tr * (1 - sh) + sr * sh)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(tg * (1 - sh) + sg * sh)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(tb * (1 - sh) + sb * sh)));
      data[idx + 3] = edgePx < 1.15 ? Math.round((edgePx / 1.15) * 255) : 255;
      idx += 4;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Fallback overlay pass used before image decode or in headless hosts without `window.Image`. */
export function drawMoonPhaseShadow(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  phase: number,
  tint: MoonTint = SCENE_MOON_TINTS['clear-night'],
): void {
  const w = Math.max(32, Math.round(width));
  const h = Math.max(32, Math.round(height));
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(cx, cy);

  const phi = phase * Math.PI * 2;
  const lx = Math.sin(phi);
  const ly = -0.06;
  const lz = -Math.cos(phi);
  const len = Math.hypot(lx, ly, lz) || 1;
  const sx = lx / len;
  const sy = ly / len;
  const sz = lz / len;
  const nonFull = sz > 0 ? Math.min(1, Math.hypot(sx, sy)) : 1;
  const halfWidth = 0.08 + 0.3 * nonFull;
  const invSpan = 1 / (2 * halfWidth);

  const [lr, lg, lb] = tint.lit;
  const [sr, sg, sb] = tint.shadow;
  const glazeBase = Math.min(0.28, tint.strength * 0.45);
  const shadowMax = tint.shadowOpacity;

  let p = 0;
  for (let py = 0; py < h; py++) {
    for (let px0 = 0; px0 < w; px0++) {
      const mx = (px0 + 0.5 - cx) / r;
      const my = (py + 0.5 - cy) / r;
      const r2 = mx * mx + my * my;
      const edgePx = (1 - Math.sqrt(r2)) * r;
      if (edgePx <= 0) {
        data[p++] = 0;
        data[p++] = 0;
        data[p++] = 0;
        data[p++] = 0;
        continue;
      }
      const mz = Math.sqrt(Math.max(0, 1 - r2));
      const ndotl = mx * sx + my * sy + mz * sz;
      const t = Math.max(0, Math.min(1, (ndotl + halfWidth) * invSpan));
      const smooth = t * t * (3 - 2 * t);
      const lit = 0.7 * smooth + 0.3 * t;
      const litAlpha = lit * glazeBase;
      const shdAlpha = (1 - lit) * shadowMax;
      const outAlpha = Math.min(0.92, litAlpha + shdAlpha);
      if (outAlpha <= 0.002) {
        data[p++] = 0;
        data[p++] = 0;
        data[p++] = 0;
        data[p++] = 0;
        continue;
      }
      const inv = 1 / (litAlpha + shdAlpha);
      const aa = edgePx < 1.15 ? edgePx / 1.15 : 1;
      data[p++] = Math.round((lr * litAlpha + sr * shdAlpha) * inv);
      data[p++] = Math.round((lg * litAlpha + sg * shdAlpha) * inv);
      data[p++] = Math.round((lb * litAlpha + sb * shdAlpha) * inv);
      data[p++] = Math.round(outAlpha * aa * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Photorealistic NASA LRO lunar sphere with rich multiply tinting and real-time 3D phase shadow. */
export function MoonDisc({
  phase,
  size = 92,
  scene = 'clear-night',
  rotationDeg = 0,
  tint: customTint,
}: {
  readonly phase: number;
  readonly size?: number;
  readonly scene?: WeatherSceneKind;
  readonly rotationDeg?: number;
  readonly tint?: MoonTint;
}): React.ReactElement {
  const t = useTranslation();
  const quantizedPhase = Math.round(phase * 360) / 360;
  const resolvedTint = customTint ?? moonTintForScene(scene);
  const decodedMoon = useDecodedMoonImage();

  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D, dim: { readonly width: number; readonly height: number }) => {
      const w = Math.max(32, ctx.canvas.width || Math.round(dim.width));
      const h = Math.max(32, ctx.canvas.height || Math.round(dim.height));
      if (decodedMoon) {
        drawTintedMoon(ctx, decodedMoon, w, h, quantizedPhase, rotationDeg, resolvedTint);
      } else {
        drawMoonPhaseShadow(ctx, w, h, quantizedPhase, resolvedTint);
      }
    },
    [decodedMoon, quantizedPhase, resolvedTint, rotationDeg],
  );
  const [gr, gg, gb] = resolvedTint.lit;

  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(size),
          flexShrink: 0,
          overflow: 'hidden',
        },
        corners: corners(size / 2, 'round'),
        shadows: [
          { offsetX: 0, offsetY: 6, blurRadius: 16, color: rgba(0, 0, 0, 0.36) },
          { offsetX: 0, offsetY: 0, blurRadius: 18, color: rgba(gr, gg, gb, 0.2) },
        ],
      }}
    >
      {!decodedMoon && (
        <Box
          style={{
            layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
            transform: rotationDeg !== 0 ? { rotateDeg: rotationDeg } : undefined,
          }}
        >
          <Image
            src={NASA_MOON_DATA_URL}
            alt={t('Moon phase')}
            objectFit="cover"
            style={{
              layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
            }}
          />
        </Box>
      )}
      <Box
        ariaHidden={decodedMoon ? undefined : true}
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          transform: !decodedMoon && rotationDeg !== 0 ? { rotateDeg: rotationDeg } : undefined,
          pointerEvents: 'none',
        }}
      >
        <Canvas width={size} height={size} onDraw={draw} aria-label={t('Moon phase')} />
      </Box>
    </Box>
  );
}
