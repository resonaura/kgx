/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../locale/system.js';
import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { MapView, type MapCamera, type MapStage } from '@kgx/maps';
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
import { mapLanguage } from '../maps/format.js';
import { formatSpeedNumber, formatTemp, speedUnitLabel } from './codes.js';
import {
  INK_MUTED,
  INK_PRIMARY,
  INK_SECONDARY,
  RadarTimeline,
  WeatherCard,
  WeatherSurfaceContext,
} from './card.js';
import { startFrames, useLively, usePaused } from './live/frames.js';
import {
  createRadarDrawCache,
  createStreamParticles,
  drawWeatherMapFrame,
  RADAR_LOOP_END,
  type RadarDrawCache,
  type StreamParticle,
} from './radar-draw.js';
import { isCardSeen } from './scene.js';
import { createRadarTimelineChannel } from './tiles.js';
import type { MapLayerKind, TempUnit, WeatherSnapshot } from './types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

interface SurfaceCanvas extends HTMLCanvasElement {
  present?: () => void;
  flush?: () => void;
}

const MAP = 'weather-map';

/** The map counts squares of 512 points, one level less than the field of the weather. */
const cameraOf = (latitude: number, longitude: number, zoom: number): MapCamera => ({
  center: [longitude, latitude],
  zoom: zoom - 1,
  bearing: 0,
  pitch: 0,
});

/** Rain, wind and warmth of the region over the map of the system, as they change by the hour. */
export const WeatherRadarCard = React.memo(function WeatherRadarCard({
  snapshot,
  layer,
  unit,
  onLayerChange,
  onOpenFullscreen,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly layer: MapLayerKind;
  readonly unit: TempUnit;
  readonly onLayerChange: (layer: MapLayerKind) => void;
  readonly onOpenFullscreen?: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const systemUnits = useSystemTimeLocale();
  const language = mapLanguage(systemUnits.preferredLanguages[0]);
  const windUnit = systemUnits.measurementSystem === 'metric' ? 'c' : 'f';

  const { viewport } = useKgxUi();
  const lively = useLively();
  const paused = usePaused();
  const surfaceCtx = React.useContext(WeatherSurfaceContext);
  const registry = surfaceCtx?.registry;
  const canvasRef = React.useRef<SurfaceCanvas | null>(null);
  const [readyTick, setReadyTick] = React.useState(0);
  const [stage, setStage] = React.useState<MapStage>();
  const [size, setSize] = React.useState({ width: 340, height: 260 });
  const zoom = 8;
  const [playing, setPlaying] = React.useState(true);
  const timeline = React.useMemo(() => createRadarTimelineChannel(), []);

  const progressRef = React.useRef(0);
  const targetRef = React.useRef<number | null>(null);
  const paintRef = React.useRef<((nowMs: number) => void) | null>(null);
  const particlesRef = React.useRef<StreamParticle[] | null>(null);
  if (!particlesRef.current) particlesRef.current = createStreamParticles(70);
  const cacheRef = React.useRef<RadarDrawCache | null>(null);
  if (!cacheRef.current) cacheRef.current = createRadarDrawCache();

  // Render the soft weather cloud/precip overlay at 1× CSS pixels (GPU bilinearly upscales) for 4× faster updates.
  const dpr = 1;
  const pixelWidth = Math.max(160, Math.round(size.width));
  const pixelHeight = Math.max(120, Math.round(size.height));
  const tintRgb = React.useMemo<readonly [number, number, number]>(() => {
    const raw = surfaceCtx?.cardTint;
    if (!raw || raw.kind !== 'rgba') return [8, 18, 36];
    return [
      Math.max(4, Math.round(raw.r * 0.42)),
      Math.max(8, Math.round(raw.g * 0.48)),
      Math.max(18, Math.round(raw.b * 0.62)),
    ];
  }, [surfaceCtx?.cardTint]);

  const live = React.useRef({
    snapshot,
    layer,
    zoom,
    playing,
    stage,
    tintRgb,
    reducedMotion: viewport.reducedMotion,
  });
  live.current = {
    snapshot,
    layer,
    zoom,
    playing,
    stage,
    tintRgb,
    reducedMotion: viewport.reducedMotion,
  };

  const { latitude, longitude } = snapshot.location;
  // Only the look at the start is asked for by the map itself.
  const [start] = React.useState(() => cameraOf(latitude, longitude, zoom));
  React.useEffect(
    () => stage?.fly(cameraOf(latitude, longitude, zoom)),
    [stage, latitude, longitude, zoom],
  );
  React.useEffect(
    () =>
      stage?.subscribe(() => {
        if (!paused.current) paintRef.current?.(Date.now());
      }),
    [stage, paused],
  );

  React.useEffect(() => {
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
        stage: ground,
        tintRgb: tint,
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
        if (Math.abs(timeline.progress - clamped) >= 0.025) timeline.push(clamped);
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawWeatherMapFrame(ctx, {
        width: size.width,
        height: size.height,
        snapshot: snap,
        layer: curLayer,
        // While the map comes closer, the weather comes with it.
        zoom: ground ? ground.camera().zoom + 1 : curZoom,
        progress: progressRef.current,
        dt,
        reducedMotion,
        particles: particlesRef.current!,
        cache: cacheRef.current!,
        ...(ground ? { stage: ground } : {}),
        showClouds: true,
        tintRgb: tint,
        tintAlpha: 0.46,
      });
      ctx.restore();
      if (typeof node.present === 'function') node.present();
      else node.flush?.();
    };

    paintRef.current = paint;
    if (viewport.reducedMotion) {
      paint(Date.now());
      return () => {
        paintRef.current = null;
      };
    }

    const stop = startFrames(
      (nowMs) => {
        if (!lively.current) return 500;
        if (!isCardSeen(registry?.current, MAP)) return 300;
        paint(nowMs);
        const { playing: moves, layer: shown } = live.current;
        return moves || shown === 'wind' || targetRef.current !== null ? 66 : 280;
      },
      lively,
      paused,
    );
    return () => {
      stop();
      paintRef.current = null;
    };
  }, [
    dpr,
    pixelHeight,
    pixelWidth,
    readyTick,
    registry,
    lively,
    size.height,
    size.width,
    timeline,
    paused,
    viewport.reducedMotion,
  ]);

  // Repaint immediately (0ms) on city switch, layer switch, zoom, or even when paused.
  React.useEffect(() => {
    if (!paused.current) paintRef.current?.(Date.now());
  }, [layer, paused, snapshot, zoom]);

  const handleTogglePlay = React.useCallback(() => {
    targetRef.current = null;
    setPlaying((p) => !p);
  }, []);
  const handleSeek = React.useCallback(
    (step: number) => {
      setPlaying(false);
      targetRef.current = step;
      timeline.push(step);
    },
    [timeline],
  );

  const badgeValue =
    layer === 'wind'
      ? String(formatSpeedNumber(snapshot.current.windSpeed, windUnit))
      : formatTemp(snapshot.current.temperature, unit).replace('°', '');
  const cardTitle =
    layer === 'wind'
      ? t('Wind Map')
      : layer === 'temperature'
        ? t('Thermal Map')
        : t('Precipitation');

  return (
    <WeatherCard
      id={MAP}
      followed
      title={cardTitle}
      glyph={layer === 'wind' ? 'wind' : 'map'}
      trailing={
        <SegmentedControl<MapLayerKind>
          size="sm"
          aria-label={t('Map overlay layer')}
          value={layer}
          onChange={onLayerChange}
          items={[
            { value: 'radar', label: t('Radar') },
            { value: 'wind', label: t('Wind') },
            { value: 'temperature', label: t('Temp') },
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
        <Box
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            pointerEvents: 'none',
          }}
        >
          <MapView
            ariaLabel={cardTitle}
            look={{
              monochrome: true,
              ground: 'standard',
              depth: '2d',
              dark: true,
              language,
              places: false,
            }}
            start={start}
            onStage={setStage}
          />
        </Box>
        {onOpenFullscreen && (
          <Pressable
            ariaLabel={t('Open full screen weather map')}
            onActivate={onOpenFullscreen}
            style={{
              layout: { position: 'absolute', inset: insets(0), zIndex: 2 },
              cursor: 'pointer',
            }}
          />
        )}
        <CanvasSurface
          canvasRef={canvasRef}
          onCanvasReady={() => setReadyTick((n) => n + 1)}
          contextKind="2d"
          width={pixelWidth}
          height={pixelHeight}
          ariaLabel={`${cardTitle}: ${snapshot.location.name}`}
          style={{
            layout: { position: 'relative', width: pct(100), height: pct(100) },
            pointerEvents: 'none',
          }}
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

        {onOpenFullscreen && (
          <Stack
            gapPx={4}
            style={{
              layout: { position: 'absolute', inset: { right: px(8), top: px(8) }, zIndex: 5 },
            }}
          >
            <Pressable
              ariaLabel={t('Full Screen')}
              title={t('Full Screen')}
              onActivate={onOpenFullscreen}
              style={{
                layout: {
                  width: px(28),
                  height: px(28),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(8, 'round'),
                material: new SolidMaterial(rgba(10, 18, 34, 0.78)),
                border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.18) },
                cursor: 'pointer',
              }}
            >
              <KgxIcon name="maximize-2" size={13} color={INK_PRIMARY} />
            </Pressable>
          </Stack>
        )}

        <RadarTimeline
          playing={playing}
          channel={timeline}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
        />
      </Box>
      <Row justify="between" align="center" gapPx={8} style={{ layout: { width: pct(100) } }}>
        <Text size={11} style={{ typography: { color: INK_MUTED } }}>
          {layer === 'wind'
            ? t('Vector streamlines · {unit} field', { unit: localize(speedUnitLabel(windUnit)) })
            : layer === 'temperature'
              ? t('Regional 5×5 surface isotherm blend')
              : t('Live 5×5 Open-Meteo precipitation mesh')}
        </Text>
        <Text size={10} style={{ typography: { color: INK_MUTED, whiteSpace: 'nowrap' } }}>
          OpenFreeMap · © OpenStreetMap
        </Text>
      </Row>
    </WeatherCard>
  );
});
