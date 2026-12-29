/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { timeText } from '../../locale/time/hours.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import * as React from 'react';
import { resolveColorToCss, resolveColorToSrgb } from '@kgx/host';
import { colorToken, corners, mixColor, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Canvas, useKgxUi } from '@kgx/ui';
import { zoneTimeInfo } from './cities.js';
import type { WorldCityEntry } from './types.js';
import {
  CONTINENT_POLYGONS,
  computeSubsolarPoint,
  fitWorldMapViewport,
  MAP_LAT_BOTTOM,
  MAP_LAT_TOP,
  projectLonLat,
  solarNightOpacity,
  type MapViewport,
  type SubsolarPoint,
} from './world-map-data.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

const RAD = Math.PI / 180;
const TWILIGHT_GRID_W = 240;
const TWILIGHT_GRID_H = 90;
const BAYER_2X2 = [-0.375, 0.125, 0.375, -0.125] as const;

type OffscreenSurface = HTMLCanvasElement | OffscreenCanvas;

function createTwilightSurface(): OffscreenSurface | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(TWILIGHT_GRID_W, TWILIGHT_GRID_H);
  }
  if (typeof document !== 'undefined') {
    const el = document.createElement('canvas');
    el.width = TWILIGHT_GRID_W;
    el.height = TWILIGHT_GRID_H;
    return el;
  }
  return null;
}

/**
 * Renders a continuous per-pixel astronomical twilight & night shadow gradient (zero stepped
 * bands / zero posterization) into a reusable offscreen surface and upscales smoothly.
 */
const TWILIGHT_COS_HA = new Float32Array(TWILIGHT_GRID_W);
let cachedTwilightImg: ImageData | null = null;

function drawSmoothTwilightShadow(
  ctx: CanvasRenderingContext2D,
  vp: MapViewport,
  sun: SubsolarPoint,
  rgb: readonly [number, number, number],
  maxAlpha: number,
  surfaceRef: React.RefObject<OffscreenSurface | null>,
): void {
  const surface = surfaceRef.current ?? createTwilightSurface();
  if (!surface) return;
  surfaceRef.current = surface;
  const off = surface.getContext('2d') as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!off || typeof off.createImageData !== 'function') return;

  if (!cachedTwilightImg) {
    cachedTwilightImg = off.createImageData(TWILIGHT_GRID_W, TWILIGHT_GRID_H);
  }
  const img = cachedTwilightImg;
  const data = img.data;
  const decRad = sun.latitude * RAD;
  const sinDec = Math.sin(decRad);
  const cosDec = Math.cos(decRad);
  const [r, g, b] = rgb;
  const alphaScale = maxAlpha * 255;

  for (let x = 0; x < TWILIGHT_GRID_W; x++) {
    const lon = -180 + ((x + 0.5) / TWILIGHT_GRID_W) * 360;
    TWILIGHT_COS_HA[x] = Math.cos((lon - sun.longitude) * RAD);
  }

  let offset = 0;
  for (let y = 0; y < TWILIGHT_GRID_H; y++) {
    const lat = MAP_LAT_TOP - ((y + 0.5) / TWILIGHT_GRID_H) * (MAP_LAT_TOP - MAP_LAT_BOTTOM);
    const latRad = lat * RAD;
    const termA = sinDec * Math.sin(latRad);
    const termB = cosDec * Math.cos(latRad);
    const bayerRow = (y & 1) << 1;

    for (let x = 0; x < TWILIGHT_GRID_W; x++) {
      const sinElev = termA + termB * TWILIGHT_COS_HA[x]!;
      const night = solarNightOpacity(sinElev);
      const dither = BAYER_2X2[bayerRow | (x & 1)]!;
      const alpha =
        night <= 0 ? 0 : Math.max(0, Math.min(255, Math.round(night * alphaScale + dither)));
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = alpha;
      offset += 4;
    }
  }
  off.putImageData(img, 0, 0);

  const prevSmooth = ctx.imageSmoothingEnabled;
  const prevQuality = ctx.imageSmoothingQuality;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(surface, vp.offsetX, vp.offsetY, vp.mapW, vp.mapH);
  ctx.imageSmoothingEnabled = prevSmooth;
  ctx.imageSmoothingQuality = prevQuality;
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export interface WorldDayNightMapProps {
  readonly cities: readonly WorldCityEntry[];
  readonly now: Date;
  readonly use24Hour: boolean;
  readonly width: number;
  readonly height: number;
  readonly compact?: boolean;
  readonly mono?: boolean;
  readonly selectedCityId?: string | null;
}

/**
 * Renders the accurate Natural Earth 110m World Clock map with a continuous smooth per-pixel
 * solar twilight/night gradient and theme-derived palette colors.
 */
export const WorldDayNightMap = React.memo(function WorldDayNightMap({
  cities,
  now,
  use24Hour,
  width,
  height,
  compact = false,
  mono = false,
  selectedCityId,
}: WorldDayNightMapProps): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const { theme } = useKgxUi();
  const dark = theme.mode === 'dark';
  const twilightSurfaceRef = React.useRef<OffscreenSurface | null>(null);

  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D, dim: { readonly width: number; readonly height: number }) => {
      const w = Math.max(120, dim.width || width);
      const h = Math.max(80, dim.height || height);
      const vp = fitWorldMapViewport(w, h);
      const css = (value: Parameters<typeof resolveColorToCss>[0]): string =>
        resolveColorToCss(value, theme, false);

      ctx.clearRect(0, 0, w, h);

      // Theme-derived ocean surface gradient
      const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
      if (mono) {
        oceanGrad.addColorStop(0, css(colorToken('textPrimary', 0.04)));
        oceanGrad.addColorStop(1, css(colorToken('textPrimary', 0.02)));
      } else {
        oceanGrad.addColorStop(0, css(colorToken('surfaceSecondary')));
        oceanGrad.addColorStop(1, css(colorToken('background')));
      }
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle latitude / longitude graticule clipped to the aspect-locked map area
      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.offsetX, vp.offsetY, vp.mapW, vp.mapH);
      ctx.clip();

      ctx.strokeStyle = css(colorToken('separator', 0.55));
      ctx.lineWidth = 0.85;
      for (let lon = -150; lon <= 150; lon += 30) {
        const [x] = projectLonLat(lon, 0, vp);
        ctx.beginPath();
        ctx.moveTo(x, vp.offsetY);
        ctx.lineTo(x, vp.offsetY + vp.mapH);
        ctx.stroke();
      }
      for (const lat of [-30, 0, 30, 60]) {
        const [, y] = projectLonLat(0, lat, vp);
        ctx.beginPath();
        ctx.moveTo(vp.offsetX, y);
        ctx.lineTo(vp.offsetX + vp.mapW, y);
        ctx.stroke();
      }

      // Natural Earth 110m land masses colored strictly from the active app palette
      ctx.fillStyle = mono
        ? css(colorToken('textPrimary', 0.2))
        : css(
            mixColor(colorToken('surfaceElevated'), colorToken('textPrimary'), dark ? 0.17 : 0.16),
          );
      ctx.strokeStyle = mono
        ? css(colorToken('textPrimary', 0.28))
        : css(colorToken('border', dark ? 0.7 : 0.9));
      ctx.lineWidth = compact ? 0.55 : 0.75;

      for (const poly of CONTINENT_POLYGONS) {
        ctx.beginPath();
        poly.forEach(([lon, lat], idx) => {
          const [x, y] = projectLonLat(lon, lat, vp);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Continuous per-pixel astronomical twilight & night shadow gradient (zero banding)
      const sun = computeSubsolarPoint(now);
      const [nr, ng, nb] = resolveColorToSrgb(
        dark ? colorToken('backdropDim') : colorToken('ink'),
        theme,
      );
      const maxNightAlpha = mono ? (dark ? 0.56 : 0.22) : dark ? 0.72 : 0.28;
      drawSmoothTwilightShadow(ctx, vp, sun, [nr, ng, nb], maxNightAlpha, twilightSurfaceRef);
      ctx.restore();

      // Plot pinned city markers + non-overlapping time pills
      const placedBoxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
      const accentCss = css(mono ? colorToken('textPrimary') : colorToken('accent'));
      const accentSoftCss = css(
        mono ? colorToken('textPrimary', 0.22) : colorToken('accent', 0.28),
      );
      const accentFgCss = css(mono ? colorToken('surface') : colorToken('accentForeground'));
      const pillBgCss = css(colorToken('card', 0.9));
      const pillBorderCss = css(colorToken('border'));
      const textPrimaryCss = css(colorToken('textPrimary'));
      const pinStrokeCss = css(colorToken('surface'));

      for (const city of cities) {
        const [pxX, pxY] = projectLonLat(city.longitude, city.latitude, vp);
        const info = zoneTimeInfo(now, city.timezone, use24Hour);
        const isLocal = city.isLocal === true;
        const isSelected = selectedCityId === city.id;
        const pinColor = isLocal || isSelected ? accentCss : css(colorToken('textPrimary', 0.88));

        if (isLocal || isSelected) {
          ctx.beginPath();
          ctx.arc(pxX, pxY, compact ? 6 : 8, 0, Math.PI * 2);
          ctx.fillStyle = accentSoftCss;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(pxX, pxY, isLocal ? (compact ? 3.2 : 4.2) : compact ? 2.4 : 3.2, 0, Math.PI * 2);
        ctx.fillStyle = pinColor;
        ctx.fill();
        ctx.strokeStyle = pinStrokeCss;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        const timeStr = timeText(system, info.hour * 60 + info.minute);
        const labelText = compact ? city.code : `${localize(city.name)}  ${timeStr}`;
        ctx.font = compact
          ? '600 9px Inter, system-ui, sans-serif'
          : '600 10.5px Inter, system-ui, sans-serif';
        const metrics = ctx.measureText(labelText);
        const padX = compact ? 5 : 7;
        const pillH = compact ? 15 : 19;
        const pillW = metrics.width + padX * 2;
        const gap = compact ? 5 : 7;

        const candidates = [
          { x: pxX - pillW / 2, y: pxY - gap - pillH },
          { x: pxX - pillW / 2, y: pxY + gap },
          { x: pxX + gap, y: pxY - pillH / 2 },
          { x: pxX - gap - pillW, y: pxY - pillH / 2 },
        ];
        let best = candidates[0]!;
        for (const cand of candidates) {
          const cx = Math.max(6, Math.min(w - pillW - 6, cand.x));
          const cy = Math.max(4, Math.min(h - pillH - 4, cand.y));
          const collides = placedBoxes.some(
            (b) =>
              !(cx + pillW + 2 < b.x0 || cx - 2 > b.x1 || cy + pillH + 2 < b.y0 || cy - 2 > b.y1),
          );
          if (!collides) {
            best = { x: cx, y: cy };
            break;
          }
        }
        const bx = Math.max(6, Math.min(w - pillW - 6, best.x));
        const by = Math.max(4, Math.min(h - pillH - 4, best.y));
        placedBoxes.push({ x0: bx, y0: by, x1: bx + pillW, y1: by + pillH });

        drawRoundedPill(ctx, bx, by, pillW, pillH, pillH / 2);
        ctx.fillStyle = isLocal ? accentCss : pillBgCss;
        ctx.fill();
        ctx.strokeStyle = isLocal ? css(colorToken('accentForeground', 0.2)) : pillBorderCss;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = isLocal ? accentFgCss : textPrimaryCss;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillText(labelText, bx + padX, by + pillH / 2 + 0.5);
      }
    },
    [
      cities,
      now,
      use24Hour,
      system,
      localize,
      width,
      height,
      compact,
      mono,
      dark,
      selectedCityId,
      theme,
    ],
  );

  return (
    <Box
      dataKind="clock-world-map"
      style={{
        layout: {
          position: 'relative',
          width: pct(100),
          height: px(height),
          overflow: 'hidden',
          flexShrink: 0,
        },
        corners: corners(compact ? 14 : 18, 'superellipse', 1.5),
        border: { width: 1, style: 'solid', color: colorToken('border') },
        material: new SolidMaterial(colorToken('surfaceSecondary')),
      }}
    >
      <Canvas
        width={width}
        height={height}
        onDraw={draw}
        aria-label={t('World Clock solar day and night map')}
      />
    </Box>
  );
});
