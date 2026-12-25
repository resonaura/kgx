/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  BackdropMaterial,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type ColorValue,
  type GradientStop,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostBounds } from '@kgx/host';
import { Box, CanvasSurface, GlassRim, Row, Text, useKgxUi } from '@kgx/ui';
import { isRainyScene, isSnowyScene } from './codes.js';
import { removeCardBounds, setCardBounds, type WeatherBoundsRegistry } from './scene.js';
import { SkyRenderer } from './sky.js';
import { MetricGlyph } from './symbols.js';
import type { WeatherSceneKind } from './types.js';

export const INK_PRIMARY = rgba(255, 255, 255, 0.96);
export const INK_SECONDARY = rgba(236, 245, 255, 0.8);
export const INK_MUTED = rgba(214, 230, 248, 0.6);
export const HAIRLINE = rgba(255, 255, 255, 0.14);

export interface WeatherSurfaceContextValue {
  readonly registry: React.RefObject<WeatherBoundsRegistry>;
  readonly cardTint: ColorValue;
  readonly accent: ColorValue;
  readonly accentCss: string;
  readonly scene: WeatherSceneKind;
  readonly trackBounds: boolean;
}

export const WeatherSurfaceContext = React.createContext<WeatherSurfaceContextValue | null>(null);

export const CARD_RADIUS = 18;

/**
 * Translucent frosted atmospheric glass tile powered by `BackdropMaterial` + `<GlassRim />`.
 * Keeps full specular continuous-corner rim lighting while avoiding heavy per-card refraction
 * passes, and registers bounds only when precipitation physics is active.
 */
export function WeatherCard({
  id,
  title,
  glyph,
  trailing,
  paddingPx = 15,
  style,
  children,
}: {
  readonly id: string;
  readonly title?: string;
  readonly glyph?: Parameters<typeof MetricGlyph>[0]['kind'];
  readonly trailing?: React.ReactNode;
  readonly paddingPx?: number;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const ctx = React.useContext(WeatherSurfaceContext);
  const track = ctx?.trackBounds ?? false;
  const tint = ctx?.cardTint ?? rgba(14, 26, 42, 0.46);
  const cardCorners = corners(CARD_RADIUS, 'superellipse', 1.4);

  const material = React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(rgba(16, 26, 40, 0.88))
        : new BackdropMaterial(
            {
              blurRadius: 16,
              saturation: 1.25,
              vibrancy: 'regular',
              tintColor: tint,
              tintOpacity: 0.56,
            },
            { fallbackColor: rgba(16, 26, 40, 0.68) },
          ),
    [tint, viewport.reducedTransparency],
  );

  const handleBounds = React.useCallback(
    (bounds: HostBounds) => {
      const reg = ctx?.registry.current;
      if (!reg) return;
      setCardBounds(reg, id, bounds, CARD_RADIUS);
    },
    [ctx, id],
  );

  React.useEffect(() => {
    const registry = ctx?.registry;
    return () => {
      if (registry?.current) removeCardBounds(registry.current, id);
    };
  }, [ctx, id]);

  const { layout: styleLayout, typography: styleTypography, ...restStyle } = style ?? {};

  return (
    <Box
      dataKind="weather-card"
      dataAttrs={{ 'data-weather-card': id }}
      onBoundsChange={track ? handleBounds : undefined}
      style={{
        corners: cardCorners,
        border: { width: 0.5, style: 'solid', color: rgba(255, 255, 255, 0.14) },
        shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 22, color: rgba(4, 10, 22, 0.2) }],
        ...restStyle,
        layout: {
          position: 'relative',
          zIndex: 0,
          width: pct(100),
          minWidth: px(0),
          flexGrow: 1,
          display: 'flex',
          direction: 'column',
          gap: px(10),
          padding: insets(paddingPx),
          ...styleLayout,
        },
        typography: { color: INK_PRIMARY, ...styleTypography },
      }}
    >
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0), zIndex: -1, overflow: 'hidden' },
          corners: cardCorners,
          material,
          pointerEvents: 'none',
        }}
      />
      {(title !== undefined || trailing !== undefined) && (
        <Row justify="between" align="center" gapPx={8} style={{ layout: { width: pct(100) } }}>
          <Row
            align="center"
            gapPx={6}
            style={{ layout: { minWidth: px(0), flexGrow: 1, flexShrink: 1 } }}
          >
            {glyph && <MetricGlyph kind={glyph} size={13} color="rgba(222, 236, 252, 0.72)" />}
            {title && (
              <Text
                size={11}
                weight={600}
                style={{
                  typography: {
                    color: INK_MUTED,
                    uppercase: true,
                    letterSpacing: 0.06,
                    truncate: true,
                    whiteSpace: 'nowrap',
                  },
                }}
              >
                {title}
              </Text>
            )}
          </Row>
          {trailing}
        </Row>
      )}
      {children}
      {!viewport.reducedTransparency && (
        <GlassRim preset="card" continuous radiusPx={CARD_RADIUS} opacity={0.68} />
      )}
    </Box>
  );
}

/** Multi-stop horizontal spectrum bar (UV Index / AQI) with glowing position dot. */
export function SpectrumBar({
  ratio,
  stops,
  heightPx = 5,
}: {
  readonly ratio: number;
  readonly stops: readonly GradientStop[];
  readonly heightPx?: number;
}): React.ReactElement {
  const clamped = Math.max(0, Math.min(1, ratio));
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: pct(100),
          height: px(heightPx + 6),
          display: 'flex',
          alignItems: 'center',
        },
      }}
    >
      <Box
        style={{
          layout: { width: pct(100), height: px(heightPx) },
          corners: corners(999, 'round'),
          material: new GradientMaterial(stops, 90, 'linear'),
        }}
      />
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: pct(clamped * 100), top: px(0) },
            width: px(heightPx + 6),
            height: px(heightPx + 6),
          },
          transform: { translateX: -((heightPx + 6) / 2) },
          corners: corners(999, 'round'),
          material: new SolidMaterial(rgba(255, 255, 255, 0.98)),
          border: { width: 2, style: 'solid', color: rgba(14, 24, 38, 0.68) },
          shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 5, color: rgba(0, 0, 0, 0.45) }],
        }}
      />
    </Box>
  );
}

/** Hairline horizontal rule inside atmospheric glass cards. */
export function CardRule(): React.ReactElement {
  return (
    <Box
      ariaHidden
      style={{
        layout: { width: pct(100), height: px(1), margin: insets(2, 0) },
        material: new SolidMaterial(HAIRLINE),
      }}
    />
  );
}

interface MiniSurfaceCanvas extends HTMLCanvasElement {
  present?: () => void;
  flush?: () => void;
}

/**
 * Compact GPU-upscaled live sky backdrop for visible virtualized sidebar city cards.
 * Renders a 96×40 volumetric FBM sky + miniature stars/rain/snow at ~10 FPS (<0.4ms/card).
 */
export function WeatherMiniSky({
  scene,
  windSpeed,
  seed,
}: {
  readonly scene: WeatherSceneKind;
  readonly windSpeed: number;
  readonly seed: number;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const canvasRef = React.useRef<MiniSurfaceCanvas | null>(null);
  const skyRef = React.useRef<SkyRenderer | null>(null);
  if (!skyRef.current)
    skyRef.current = new SkyRenderer(Math.floor(Math.random() * 1_000_000) + seed * 7919);
  const [readyTick, setReadyTick] = React.useState(0);
  const live = React.useRef({ scene, windSpeed });
  live.current = { scene, windSpeed };

  React.useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | null = null;
    let lastMs = 0;
    const startMs = Date.now() - seed * 1700;
    const sky = skyRef.current!;
    const w = 96;
    const h = 40;
    const interval = 95 + (seed % 4) * 12;

    const paint = (nowMs: number): void => {
      const node = canvasRef.current;
      if (!node || typeof node.getContext !== 'function') return;
      if (node.width !== w) node.width = w;
      if (node.height !== h) node.height = h;
      const ctx = node.getContext('2d');
      if (!ctx) return;

      const dt = lastMs === 0 ? 0.08 : Math.min(0.14, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const tSec = (nowMs - startMs) / 1000;
      const { scene: s, windSpeed: ws } = live.current;

      sky.step(viewport.reducedMotion ? 0 : dt, w, h, s, ws);
      sky.draw(ctx, w, h, s, viewport.reducedMotion ? 1.5 : tSec, ws);

      // Subtle miniature stars, rain streaks, or snow specks matching the city's live weather.
      if (sky.currentStarOpacity > 0.1) {
        ctx.fillStyle = `rgba(232, 242, 255, ${(sky.currentStarOpacity * 0.72).toFixed(3)})`;
        for (let i = 0; i < 18; i++) {
          const sx = ((i * 29 + seed * 13) % 92) + 2;
          const sy = ((i * 17 + seed * 7) % 28) + 2;
          ctx.fillRect(sx, sy, 0.85, 0.85);
        }
      }
      if (isRainyScene(s)) {
        ctx.strokeStyle = 'rgba(210, 234, 255, 0.24)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (let i = 0; i < 14; i++) {
          const rx = ((i * 19 + seed * 11 + tSec * 22) % (w + 12)) - 6;
          const ry = ((i * 13 + tSec * 92) % (h + 10)) - 5;
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx + 1.1, ry + 5.5);
        }
        ctx.stroke();
      } else if (isSnowyScene(s)) {
        ctx.fillStyle = 'rgba(240, 248, 255, 0.65)';
        for (let i = 0; i < 14; i++) {
          const sx = (((i * 23 + seed * 9 + Math.sin(tSec * 1.4 + i) * 4) % w) + w) % w;
          const sy = (i * 11 + tSec * 16) % h;
          ctx.fillRect(sx, sy, 1.1, 1.1);
        }
      }

      if (typeof node.present === 'function') node.present();
      else node.flush?.();
    };

    paint(Date.now());
    if (viewport.reducedMotion) return undefined;

    let lastDraw = 0;
    const tick = (nowMs: number): void => {
      if (cancelled) return;
      if (nowMs - lastDraw >= interval) {
        lastDraw = nowMs;
        paint(nowMs);
      }
      if (!cancelled) {
        if (typeof globalThis.requestAnimationFrame === 'function') {
          const id = globalThis.requestAnimationFrame(tick);
          stop = () => globalThis.cancelAnimationFrame?.(id);
        } else {
          const id = setTimeout(() => tick(Date.now()), interval);
          stop = () => clearTimeout(id);
        }
      }
    };
    const initId =
      typeof globalThis.requestAnimationFrame === 'function'
        ? globalThis.requestAnimationFrame(tick)
        : null;
    if (initId !== null) stop = () => globalThis.cancelAnimationFrame?.(initId);
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [readyTick, seed, viewport.reducedMotion]);

  return (
    <Box
      ariaHidden
      dataKind="weather-mini-sky"
      style={{
        layout: { position: 'absolute', inset: insets(0), overflow: 'hidden', zIndex: 0 },
        pointerEvents: 'none',
      }}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        onCanvasReady={() => setReadyTick((n) => n + 1)}
        contextKind="2d"
        width={96}
        height={40}
        ariaHidden
        style={{ layout: { width: pct(100), height: pct(100) }, pointerEvents: 'none' }}
      />
    </Box>
  );
}
