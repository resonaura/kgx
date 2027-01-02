/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { MapView, type MapCamera, type MapStage } from '@kgx/maps';
import {
  Box,
  Button,
  CanvasSurface,
  KgxIcon,
  Pressable,
  Row,
  SegmentedControl,
  Stack,
  Text,
  useKgxUi,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { mapLanguage } from '../../maps/format.js';
import { formatSpeedNumber, formatTemp } from '../codes.js';
import { INK_PRIMARY, INK_SECONDARY, RadarTimeline, WeatherSurfaceContext } from '../card.js';
import { startFrames, useLively, usePaused } from '../live/frames.js';
import {
  createRadarDrawCache,
  createStreamParticles,
  drawWeatherMapFrame,
  RADAR_LOOP_END,
  type RadarDrawCache,
  type StreamParticle,
} from '../radar-draw.js';
import { createRadarTimelineChannel } from '../tiles.js';
import type { MapLayerKind, TempUnit, WeatherSnapshot } from '../types.js';

interface SurfaceCanvas extends HTMLCanvasElement {
  present?: () => void;
  flush?: () => void;
}

const cameraOf = (latitude: number, longitude: number, zoom: number): MapCamera => ({
  center: [longitude, latitude],
  zoom,
  bearing: 0,
  pitch: 0,
});

function HudIconButton({
  icon,
  label,
  active = false,
  onPress,
}: {
  readonly icon: 'locate-fixed' | 'globe' | 'plus' | 'minus';
  readonly label: string;
  readonly active?: boolean;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={onPress}
      style={{
        layout: {
          width: px(30),
          height: px(30),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(9, 'round'),
        material: new SolidMaterial(active ? rgba(42, 132, 238, 0.86) : rgba(10, 18, 34, 0.8)),
        border: { width: 1, style: 'solid', color: rgba(255, 255, 255, active ? 0.18 : 0.16) },
        cursor: 'pointer',
      }}
    >
      <KgxIcon name={icon} size={14} color={INK_PRIMARY} />
    </Pressable>
  );
}

/**
 * Fullscreen interactive dark-tinted Weather Map with drifting clouds, precipitation, wind, and
 * temperature fields seamlessly projected across regional pans, zooms, and the 3D globe.
 */
export function WeatherFullscreenMap({
  snapshot,
  layer,
  unit,
  sidebarOpen,
  onLayerChange,
  onClose,
}: {
  readonly snapshot: WeatherSnapshot;
  readonly layer: MapLayerKind;
  readonly unit: TempUnit;
  readonly sidebarOpen: boolean;
  readonly onLayerChange: (layer: MapLayerKind) => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const systemUnits = useSystemTimeLocale();
  const language = mapLanguage(systemUnits.preferredLanguages[0]);
  const windUnit = systemUnits.measurementSystem === 'metric' ? 'c' : 'f';
  const { viewport } = useKgxUi();
  const lively = useLively();
  const paused = usePaused();
  const surfaceCtx = React.useContext(WeatherSurfaceContext);

  const canvasRef = React.useRef<SurfaceCanvas | null>(null);
  const [readyTick, setReadyTick] = React.useState(0);
  const [stage, setStage] = React.useState<MapStage>();
  const [size, setSize] = React.useState({ width: 920, height: 620 });
  const [playing, setPlaying] = React.useState(true);
  const [globeView, setGlobeView] = React.useState(false);
  const [pinPos, setPinPos] = React.useState<{ readonly x: number; readonly y: number } | null>(
    null,
  );
  const timeline = React.useMemo(() => createRadarTimelineChannel(), []);

  const progressRef = React.useRef(0);
  const targetRef = React.useRef<number | null>(null);
  const paintRef = React.useRef<((nowMs: number) => void) | null>(null);
  const particlesRef = React.useRef<StreamParticle[] | null>(null);
  if (!particlesRef.current) particlesRef.current = createStreamParticles(120);
  const cacheRef = React.useRef<RadarDrawCache | null>(null);
  if (!cacheRef.current) cacheRef.current = createRadarDrawCache();

  const { latitude, longitude } = snapshot.location;
  const [start] = React.useState(() => cameraOf(latitude, longitude, 7));

  const tintRgb = React.useMemo<readonly [number, number, number]>(() => {
    const raw = surfaceCtx?.cardTint;
    if (!raw || raw.kind !== 'rgba') return [8, 18, 36];
    return [
      Math.max(4, Math.round(raw.r * 0.42)),
      Math.max(8, Math.round(raw.g * 0.48)),
      Math.max(18, Math.round(raw.b * 0.62)),
    ];
  }, [surfaceCtx?.cardTint]);

  const pixelWidth = Math.max(240, Math.round(size.width));
  const pixelHeight = Math.max(180, Math.round(size.height));

  const live = React.useRef({
    snapshot,
    layer,
    playing,
    stage,
    tintRgb,
    reducedMotion: viewport.reducedMotion,
  });
  live.current = { snapshot, layer, playing, stage, tintRgb, reducedMotion: viewport.reducedMotion };

  const syncPin = React.useCallback(
    (s: MapStage | undefined) => {
      if (!s) return;
      const cam = s.camera();
      setGlobeView(cam.zoom < 3.4);
      const pt = s.project([longitude, latitude]);
      if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
        setPinPos(null);
        return;
      }
      // On globe view, ensure the city is on the visible front hemisphere.
      if (cam.zoom < 4.5) {
        const back = s.unproject(pt);
        if (Math.hypot(back[0] - longitude, back[1] - latitude) > 6) {
          setPinPos(null);
          return;
        }
      }
      setPinPos((prev) =>
        prev && Math.abs(prev.x - pt.x) < 0.75 && Math.abs(prev.y - pt.y) < 0.75
          ? prev
          : { x: pt.x, y: pt.y },
      );
    },
    [latitude, longitude],
  );

  React.useEffect(() => {
    if (!stage) return undefined;
    syncPin(stage);
    return stage.subscribe(() => {
      syncPin(stage);
      if (!paused.current) paintRef.current?.(Date.now());
    });
  }, [stage, paused, syncPin]);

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

      const dt = lastMs === 0 ? 0.04 : Math.min(0.08, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const {
        snapshot: snap,
        layer: curLayer,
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
          progressRef.current = (progressRef.current + dt * 0.48) % RADAR_LOOP_END;
        }
      }

      if (nowMs - lastUiSync >= 100) {
        lastUiSync = nowMs;
        const clamped = Math.min(6, progressRef.current);
        if (Math.abs(timeline.progress - clamped) >= 0.025) timeline.push(clamped);
      }

      drawWeatherMapFrame(ctx, {
        width: size.width,
        height: size.height,
        snapshot: snap,
        layer: curLayer,
        zoom: ground ? ground.camera().zoom : 7,
        progress: progressRef.current,
        dt,
        reducedMotion,
        particles: particlesRef.current!,
        cache: cacheRef.current!,
        ...(ground ? { stage: ground } : {}),
        showClouds: true,
        tintRgb: tint,
        tintAlpha: 0.42,
      });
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
        paint(nowMs);
        const { playing: moves, layer: shown } = live.current;
        return moves || shown === 'wind' || targetRef.current !== null ? 55 : 220;
      },
      lively,
      paused,
    );
    return () => {
      stop();
      paintRef.current = null;
    };
  }, [lively, paused, pixelHeight, pixelWidth, readyTick, size.height, size.width, timeline, viewport.reducedMotion]);

  React.useEffect(() => {
    if (!paused.current) paintRef.current?.(Date.now());
  }, [layer, paused, snapshot]);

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

  return (
    <Box
      dataKind="weather-fullscreen-map"
      onLayout={(m) => {
        const w = Math.max(240, Math.round(m.width));
        const h = Math.max(180, Math.round(m.height));
        setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }}
      style={{
        layout: { position: 'absolute', inset: insets(0), overflow: 'hidden', zIndex: 40 },
        material: new SolidMaterial(rgba(4, 9, 20, 0.98)),
      }}
    >
      <MapView
        ariaLabel={t('Weather Map')}
        look={{ monochrome: true, ground: 'standard', depth: '2d', dark: true, language, places: false }}
        start={start}
        onStage={setStage}
      />

      <CanvasSurface
        canvasRef={canvasRef}
        onCanvasReady={() => setReadyTick((n) => n + 1)}
        contextKind="2d"
        width={pixelWidth}
        height={pixelHeight}
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
          pointerEvents: 'none',
        }}
      />

      {pinPos &&
        pinPos.x >= -24 &&
        pinPos.x <= size.width + 24 &&
        pinPos.y >= -24 &&
        pinPos.y <= size.height + 24 && (
          <Stack
            align="center"
            gapPx={4}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(Math.round(pinPos.x)), top: px(Math.round(pinPos.y)) },
                zIndex: 6,
              },
              transform: { translateX: -16, translateY: -16 },
              pointerEvents: 'none',
            }}
          >
            <Box
              style={{
                layout: {
                  width: px(32),
                  height: px(32),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(999, 'round'),
                material: new SolidMaterial(
                  layer === 'wind' ? rgba(20, 128, 214, 0.94) : rgba(14, 22, 36, 0.92),
                ),
                border: { width: 2, style: 'solid', color: rgba(255, 255, 255, 0.92) },
                shadows: [{ offsetX: 0, offsetY: 3, blurRadius: 10, color: rgba(0, 0, 0, 0.5) }],
              }}
            >
              <Text size={13} weight={700} style={{ typography: { color: INK_PRIMARY, tabularNums: true } }}>
                {badgeValue}
              </Text>
            </Box>
            <Box
              style={{
                layout: { padding: insets(2, 8) },
                corners: corners(7, 'round'),
                material: new SolidMaterial(rgba(8, 15, 28, 0.82)),
              }}
            >
              <Text size={10.5} weight={600} style={{ typography: { color: INK_PRIMARY, whiteSpace: 'nowrap' } }}>
                {snapshot.location.name}
              </Text>
            </Box>
          </Stack>
        )}

      {/* Top HUD controls */}
      <Row
        justify="between"
        align="center"
        gapPx={10}
        style={{
          layout: {
            position: 'absolute',
            inset: { top: px(12), left: px(sidebarOpen ? 14 : WINDOW_LIGHTS_INSET), right: px(14) },
            zIndex: 10,
          },
          pointerEvents: 'none',
        }}
      >
        <Row gapPx={8} align="center" style={{ pointerEvents: 'auto' }}>
          <Button
            variant="glass"
            size="sm"
            icon={<KgxIcon name="x" size={14} />}
            aria-label={t('Close')}
            onPress={onClose}
          >
            {t('Done')}
          </Button>
          <Box
            style={{
              layout: { padding: insets(5, 11) },
              corners: corners(999, 'round'),
              material: new SolidMaterial(rgba(8, 16, 30, 0.78)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
            }}
          >
            <Text size={12} weight={600} style={{ typography: { color: INK_PRIMARY } }}>
              {`${snapshot.location.name} · ${formatTemp(snapshot.current.temperature, unit)}`}
            </Text>
          </Box>
        </Row>

        <Box style={{ pointerEvents: 'auto' }}>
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
        </Box>

        <Row gapPx={6} align="center" style={{ pointerEvents: 'auto' }}>
          <HudIconButton
            icon="locate-fixed"
            label={t('Current Location')}
            onPress={() => stage?.fly(cameraOf(latitude, longitude, 7.5))}
          />
          <HudIconButton
            icon="globe"
            label={t('Globe')}
            active={globeView}
            onPress={() => stage?.fly(cameraOf(latitude, longitude, globeView ? 7.5 : 1.5))}
          />
          <HudIconButton
            icon="plus"
            label={t('Zoom in map')}
            onPress={() => stage?.zoomBy(1.2)}
          />
          <HudIconButton
            icon="minus"
            label={t('Zoom out map')}
            onPress={() => stage?.zoomBy(-1.2)}
          />
        </Row>
      </Row>

      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { bottom: px(16), left: px(24), right: px(24) },
            maxWidth: px(520),
            margin: { left: { unit: 'auto' }, right: { unit: 'auto' } },
            zIndex: 10,
          },
        }}
      >
        <RadarTimeline
          playing={playing}
          channel={timeline}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
        />
      </Box>

      <Box
        style={{
          layout: { position: 'absolute', inset: { right: px(14), bottom: px(10) }, zIndex: 8 },
          pointerEvents: 'none',
        }}
      >
        <Text size={10} style={{ typography: { color: INK_SECONDARY } }}>
          OpenFreeMap · © OpenStreetMap
        </Text>
      </Box>
    </Box>
  );
}
