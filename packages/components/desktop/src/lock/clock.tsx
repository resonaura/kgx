/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Box, Canvas, WallpaperSurface, useKgxUi, type ResolvedWallpaper } from '@kgx/ui';
import { resolveColorToCss } from '@kgx/host';
import {
  useSystemNow,
  useSystemTimeLocale,
  formatSystemTime,
  formatSystemDate,
} from '../locale/system.js';
import { shine } from './colors.js';
import { insets, colorToken, SolidMaterial } from '@kgx/ir';
import type { LockPreferences } from './preferences.js';
import { cutGlyphs, fontOf, sheetOf, useFace, usePicture, type GlassPlace } from './glyphs.js';

export const shadow = [
  { offsetX: 0, offsetY: 1, blurRadius: 6, color: colorToken('shadow', 0.48) },
];

export function LockWallpaperLayer({ wallpaper }: { wallpaper: ResolvedWallpaper }) {
  return (
    <>
      <WallpaperSurface wallpaper={wallpaper} transitionMs={0} />
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          pointerEvents: 'none',
          material: new SolidMaterial(
            colorToken('shadow', wallpaper.topTone === 'light' ? 0.22 : 0.08),
          ),
        }}
      />
    </>
  );
}
export function solidClock(p: LockPreferences, reduced: boolean) {
  return reduced || p.opaque || p.contrast || p.material === 'Solid';
}

/** The height of the clock with its date, for a surface that places it by its top or its middle. */
export const clockHeight = (size: number) => Math.ceil(size * 0.3) + Math.ceil(size * 0.96);

/**
 * The date and the time as one drawing, so that every renderer shows the same glass: the wallpaper
 * behind the digits is blurred, cut by their outline, covered with a sheet and lit at the edges.
 */
export const LiquidGlassClock = React.memo(function LiquidGlassClock({
  prefs: p,
  size,
  wallpaper,
  surface,
}: {
  prefs: LockPreferences;
  size: number;
  wallpaper: ResolvedWallpaper;
  /** The surface under the clock and where its top is there; the clock stands in the middle. */
  surface: { width: number; height: number; top: number };
}) {
  const system = useSystemTimeLocale();
  const now = useSystemNow();
  const { viewport, theme } = useKgxUi();
  const time = formatSystemTime(system, now, { lock: true, period: false });
  const date = formatSystemDate(system, now, { weekday: 'short', month: 'short', day: 'numeric' });
  const solid = solidClock(p, viewport.reducedTransparency);
  const width = Math.ceil(size * 3.35);
  const height = clockHeight(size);
  const head = Math.ceil(size * 0.3);
  const image = wallpaper.primaryImage;
  const picture = usePicture(solid ? undefined : (image?.thumb ?? image?.src));
  const face = useFace(p.family, p.weight);
  // Clear glass has no colour of its own. The other materials take the chosen one.
  const token = p.contrast || p.material === 'Clear' ? 'infoForeground' : p.tint;
  const tint = resolveColorToCss(colorToken(token), theme, false);
  const light = resolveColorToCss(shine, theme, false);
  const shade = resolveColorToCss(colorToken('shadow', 0.34), theme, false);
  const { width: across, height: down, top } = surface;
  const paint = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.shadowColor = shade;
      ctx.shadowBlur = size * 0.05;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = fontOf(p.family, 600, size * 0.185);
      ctx.fillStyle = light;
      ctx.fillText(date, width / 2, head * 0.45);
      ctx.restore();
      const type = (to: CanvasRenderingContext2D, dy = 0) => {
        to.font = fontOf(p.family, p.weight, size);
        to.textAlign = 'center';
        to.textBaseline = 'alphabetic';
        to.letterSpacing = `${-size * 0.035}px`;
        // One digit gives the line, so that it stays still while the minutes change.
        const zero = to.measureText('0');
        const middle = zero.actualBoundingBoxAscent - zero.actualBoundingBoxDescent;
        to.fillText(time, width / 2, (head + height + middle) / 2 + dy);
      };
      if (solid) {
        ctx.save();
        ctx.fillStyle = tint;
        type(ctx);
        ctx.restore();
        return;
      }
      const place: GlassPlace = {
        width,
        height,
        surface: { width: across, height: down },
        left: (across - width) / 2,
        top,
      };
      cutGlyphs(ctx, type, place, {
        picture,
        fit: wallpaper.fit,
        blur: p.blur,
        lens: p.refraction * (p.depth ? 0.3 : 0.14),
        sheet: sheetOf(p.material, p.opacity, picture !== undefined),
        edge: Math.max(0.6, size * (p.depth ? 0.013 : 0.008)),
        gleam: 0.55 + p.refraction * 0.45,
        tint,
        light,
        shade,
      });
    },
    [
      width,
      height,
      head,
      size,
      date,
      time,
      solid,
      tint,
      light,
      shade,
      picture,
      p,
      wallpaper.fit,
      across,
      down,
      top,
    ],
  );
  return (
    <Box
      dataKind="lock-clock"
      dataAttrs={{ 'data-material': solid ? 'Solid' : p.material }}
      role="img"
      ariaLabel={date + ' ' + time}
      style={{ layout: { alignItems: 'center', direction: 'column', display: 'flex' } }}
    >
      {/* A new face draws anew: until it arrives, the browser draws a substitute. */}
      <Canvas key={face} width={width} height={height} onDraw={paint} aria-label={time} />
    </Box>
  );
});
