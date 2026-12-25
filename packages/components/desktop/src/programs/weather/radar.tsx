/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  CanvasSurface,
  KgxIcon,
  Pressable,
  Row,
  SegmentedControl,
  Stack,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { formatSpeedNumber, formatTemp, speedUnitLabel } from './codes.js';
import { INK_MUTED, INK_PRIMARY, INK_SECONDARY, WeatherCard } from './card.js';
import {
  createRadarDrawCache,
  createStreamParticles,
  drawWeatherMapFrame,
  RADAR_LOOP_END,
  type RadarDrawCache,
  type StreamParticle,
} from './radar-draw.js';
import { subscribeMapTiles } from './tiles.js';
import type { MapLayerKind, TempUnit, WeatherSnapshot } from './types.js';

interface SurfaceCanvas extends HTMLCanvasElement {
  present?: () => void;
  flush?: () => void;
}

/**
 * Interactive Retina-crisp regional Precipitation Radar, Animated Wind Flow Streamline, and Thermal
 * map powered by keyless ArcGIS Dark Gray Canvas + Open-Meteo 5×5 spatial grid with smooth continuous
 * forecast animation.
 */
export function WeatherRadarCard({
  snapshot,
  layer,
  unit,
  onLayerChange,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly layer: MapLayerKind;
  readonly unit: TempUnit;
  readonly onLayerChange: (layer: MapLayerKind) => void;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const canvasRef = React.useRef<SurfaceCanvas | null>(null);
  const [readyTick, setReadyTick] = React.useState(0);
  const [tileTick, setTileTick] = React.useState(0);
  const [size, setSize] = React.useState({ width: 340, height: 260 });
  const [zoom, setZoom] = React.useState(8);
  const [playing, setPlaying] = React.useState(true);
  const [uiProgress, setUiProgress] = React.useState(0);

  const progressRef = React.useRef(0);
  const targetRef = React.useRef<number | null>(null);
  const paintRef = React.useRef<((nowMs: number) => void) | null>(null);
  const particlesRef = React.useRef<StreamParticle[] | null>(null);
  if (!particlesRef.current) particlesRef.current = createStreamParticles(85);
  const cacheRef = React.useRef<RadarDrawCache | null>(null);
  if (!cacheRef.current) cacheRef.current = createRadarDrawCache();

  // Integer native DPR (1× or 2× Retina) eliminates fractional resampling blur on map tiles & labels.
  const rawDpr =
    typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
      ? window.devicePixelRatio
      : 1;
  const dpr = Math.max(1, Math.min(2, Math.round(rawDpr)));
  const pixelWidth = Math.max(160, Math.round(size.width * dpr));
  const pixelHeight = Math.max(120, Math.round(size.height * dpr));

  const live = React.useRef({
    snapshot,
    layer,
    zoom,
    playing,
    tileTick,
    reducedMotion: viewport.reducedMotion,
  });
  live.current = {
    snapshot,
    layer,
    zoom,
    playing,
    tileTick,
    reducedMotion: viewport.reducedMotion,
  };

  React.useEffect(() => subscribeMapTiles(() => setTileTick((n) => n + 1)), []);

  React.useEffect(() => {
    let cancelled = false;
    let rafId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let lastMs = 0;
    let lastUiSync = 0;

    const paint = (nowMs: number): void => {
      const node = canvasRef.current;
      if (!node || typeof node.getContext !== 'function') return;
      if (node.width !== pixelWidth) node.width = pixelWidth;
      if (node.height !== pixelHeight) node.height = pixelHeight;
      const ctx = node.getContext('2d');
      if (!ctx) return;

      const dt = lastMs === 0 ? 0.032 : Math.min(0.06, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const {
        snapshot: snap,
        layer: curLayer,
        zoom: curZoom,
        playing: isPlaying,
        tileTick: curTiles,
        reducedMotion,
      } = live.current;

      if (!reducedMotion) {
        if (targetRef.current !== null) {
          const diff = targetRef.current - progressRef.current;
          if (Math.abs(diff) < 0.015) {
            progressRef.current = targetRef.current;
            targetRef.current = null;
          } else {
            progressRef.current += diff * (1 - Math.exp(-dt * 10));
          }
        } else if (isPlaying) {
          progressRef.current = (progressRef.current + dt * 0.56) % RADAR_LOOP_END;
        }
      }

      if (nowMs - lastUiSync >= 95) {
        lastUiSync = nowMs;
        const clamped = Math.min(6, progressRef.current);
        setUiProgress((prev) => (Math.abs(prev - clamped) < 0.025 ? prev : clamped));
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawWeatherMapFrame(ctx, {
        width: size.width,
        height: size.height,
        dpr,
        snapshot: snap,
        layer: curLayer,
        zoom: curZoom,
        progress: progressRef.current,
        dt,
        tileTick: curTiles,
        reducedMotion,
        particles: particlesRef.current!,
        cache: cacheRef.current!,
      });
      ctx.restore();
      if (typeof node.present === 'function') node.present();
      else node.flush?.();
    };

    paintRef.current = paint;
    paint(Date.now());
    if (viewport.reducedMotion)
      return () => {
        paintRef.current = null;
      };

    let lastDraw = 0;
    const loop = (nowMs: number): void => {
      if (cancelled) return;
      const needsMotion =
        live.current.playing || live.current.layer === 'wind' || targetRef.current !== null;
      const interval = needsMotion ? 42 : 250;
      if (nowMs - lastDraw >= interval) {
        lastDraw = nowMs;
        paint(nowMs);
      }
      if (!cancelled) {
        if (typeof globalThis.requestAnimationFrame === 'function') {
          rafId = globalThis.requestAnimationFrame(loop);
        } else {
          timerId = setTimeout(() => loop(Date.now()), interval);
        }
      }
    };
    if (typeof globalThis.requestAnimationFrame === 'function') {
      rafId = globalThis.requestAnimationFrame(loop);
    } else {
      timerId = setTimeout(() => loop(Date.now()), 42);
    }
    return () => {
      cancelled = true;
      paintRef.current = null;
      if (rafId !== null) globalThis.cancelAnimationFrame?.(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [dpr, pixelHeight, pixelWidth, readyTick, size.height, size.width, viewport.reducedMotion]);

  // Repaint immediately (0ms) on city switch, layer switch, zoom, or new tile arrival even when paused.
  React.useEffect(() => {
    paintRef.current?.(Date.now());
  }, [layer, snapshot, tileTick, zoom]);

  const badgeValue =
    layer === 'wind'
      ? String(formatSpeedNumber(snapshot.current.windSpeed, unit))
      : formatTemp(snapshot.current.temperature, unit).replace('°', '');
  const cardTitle =
    layer === 'wind' ? 'Wind Map' : layer === 'temperature' ? 'Thermal Map' : 'Precipitation';
  const displayHour = Math.round(uiProgress * 2);

  return (
    <WeatherCard
      id="weather-map"
      title={cardTitle}
      glyph={layer === 'wind' ? 'wind' : 'map'}
      trailing={
        <SegmentedControl<MapLayerKind>
          size="sm"
          aria-label="Map overlay layer"
          value={layer}
          onChange={onLayerChange}
          items={[
            { value: 'radar', label: 'Radar' },
            { value: 'wind', label: 'Wind' },
            { value: 'temperature', label: 'Temp' },
          ]}
        />
      }
    >
      <Box
        onLayout={(m) => {
          const w = Math.max(120, Math.round(m.width));
          const h = Math.max(140, Math.round(m.height));
          setSize((prev) =>
            prev.width === w && prev.height === h ? prev : { width: w, height: h },
          );
        }}
        style={{
          layout: {
            position: 'relative',
            width: pct(100),
            flexGrow: 1,
            minHeight: px(222),
            overflow: 'hidden',
          },
          corners: corners(14, 'superellipse', 1.35),
          border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
        }}
      >
        <CanvasSurface
          canvasRef={canvasRef}
          onCanvasReady={() => setReadyTick((n) => n + 1)}
          contextKind="2d"
          width={pixelWidth}
          height={pixelHeight}
          ariaLabel={`${cardTitle} for ${snapshot.location.name}`}
          style={{ layout: { width: pct(100), height: pct(100) } }}
        />

        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: pct(50), top: pct(50) },
              width: px(32),
              height: px(32),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 4,
            },
            transform: { translateX: -16, translateY: -16 },
            corners: corners(999, 'round'),
            material: new SolidMaterial(
              layer === 'wind' ? rgba(20, 128, 214, 0.94) : rgba(14, 18, 28, 0.92),
            ),
            border: { width: 2, style: 'solid', color: rgba(255, 255, 255, 0.92) },
            shadows: [{ offsetX: 0, offsetY: 3, blurRadius: 10, color: rgba(0, 0, 0, 0.45) }],
            pointerEvents: 'none',
          }}
        >
          <Text
            size={13}
            weight={700}
            style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}
          >
            {badgeValue}
          </Text>
        </Box>
        <Row
          justify="center"
          align="center"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), right: px(0), top: pct(50) },
              margin: { top: px(20) },
              zIndex: 4,
            },
            pointerEvents: 'none',
          }}
        >
          <Box
            style={{
              layout: { padding: insets(2, 8) },
              corners: corners(7, 'round'),
              material: new SolidMaterial(rgba(10, 18, 30, 0.78)),
            }}
          >
            <Text
              size={10.5}
              weight={600}
              style={{ typography: { color: INK_PRIMARY, whiteSpace: 'nowrap' } }}
            >
              {snapshot.location.name}
            </Text>
          </Box>
        </Row>

        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(8), top: px(8) },
              padding: insets(3, 8),
              zIndex: 5,
            },
            corners: corners(999, 'round'),
            material: new SolidMaterial(rgba(10, 18, 30, 0.66)),
          }}
        >
          <Text
            size={10}
            weight={500}
            style={{ typography: { color: INK_SECONDARY, tabularNums: true } }}
          >
            {`${snapshot.location.latitude.toFixed(2)}°, ${snapshot.location.longitude.toFixed(2)}°`}
          </Text>
        </Box>

        <Stack
          gapPx={4}
          style={{
            layout: { position: 'absolute', inset: { right: px(8), top: px(8) }, zIndex: 5 },
          }}
        >
          {(['plus', 'minus'] as const).map((iconName) => (
            <Pressable
              key={iconName}
              ariaLabel={iconName === 'plus' ? 'Zoom in map' : 'Zoom out map'}
              onActivate={() =>
                setZoom((z) => (iconName === 'plus' ? Math.min(11, z + 1) : Math.max(6, z - 1)))
              }
              style={{
                layout: {
                  width: px(26),
                  height: px(26),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(8, 'round'),
                material: new SolidMaterial(rgba(12, 20, 34, 0.74)),
                border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
                cursor: 'pointer',
              }}
            >
              <KgxIcon name={iconName} size={13} color={INK_PRIMARY} />
            </Pressable>
          ))}
        </Stack>

        <Row
          align="center"
          justify="between"
          gapPx={8}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(8), right: px(8), bottom: px(8) },
              padding: insets(4, 9),
              zIndex: 5,
            },
            corners: corners(10, 'round'),
            material: new SolidMaterial(rgba(10, 18, 30, 0.74)),
            border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.12) },
          }}
        >
          <Pressable
            ariaLabel={playing ? 'Pause forecast map' : 'Play forecast map'}
            onActivate={() => {
              targetRef.current = null;
              setPlaying((p) => !p);
            }}
            style={{
              layout: {
                width: px(22),
                height: px(22),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              },
              corners: corners(999, 'round'),
              material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
              cursor: 'pointer',
            }}
          >
            <KgxIcon name={playing ? 'pause' : 'play'} size={11} color={INK_PRIMARY} />
          </Pressable>

          <Row align="center" gapPx={4} style={{ layout: { flexGrow: 1 } }}>
            {Array.from({ length: 7 }, (_, step) => {
              const fill =
                step < Math.floor(uiProgress)
                  ? 1
                  : step === Math.floor(uiProgress)
                    ? Math.max(0.18, uiProgress - step)
                    : 0;
              return (
                <Pressable
                  key={step}
                  ariaLabel={`Forecast +${step * 2} hours`}
                  onActivate={() => {
                    setPlaying(false);
                    targetRef.current = step;
                    setUiProgress(step);
                  }}
                  style={{
                    layout: {
                      flexGrow: 1,
                      height: px(6),
                      padding: insets(0),
                      overflow: 'hidden',
                      display: 'flex',
                      direction: 'row',
                    },
                    corners: corners(999, 'round'),
                    material: new SolidMaterial(rgba(255, 255, 255, 0.18)),
                    cursor: 'pointer',
                  }}
                >
                  {fill > 0 && (
                    <Box
                      style={{
                        layout: { width: pct(Math.round(fill * 100)), height: pct(100) },
                        corners: corners(999, 'round'),
                        material: new SolidMaterial(rgba(114, 214, 255, 0.96)),
                      }}
                    />
                  )}
                </Pressable>
              );
            })}
          </Row>

          <Text
            size={10.5}
            weight={600}
            style={{
              layout: { width: px(32) },
              typography: { color: INK_MUTED, align: 'right', tabularNums: true },
            }}
          >
            {displayHour === 0 ? 'Now' : `+${displayHour}h`}
          </Text>
        </Row>
      </Box>
      <Row justify="between" align="center" gapPx={8} style={{ layout: { width: pct(100) } }}>
        <Text size={11} style={{ typography: { color: INK_MUTED } }}>
          {layer === 'wind'
            ? `Vector streamlines · ${speedUnitLabel(unit)} field`
            : layer === 'temperature'
              ? 'Regional 5×5 surface isotherm blend'
              : 'Live 5×5 Open-Meteo precipitation mesh'}
        </Text>
        <Text size={10} style={{ typography: { color: INK_MUTED, whiteSpace: 'nowrap' } }}>
          © Esri · OSM
        </Text>
      </Row>
    </WeatherCard>
  );
}
