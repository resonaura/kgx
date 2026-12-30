/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostSurfacePointerEvent, HostSurfaceWheelEvent } from '@kgx/host';
import { Box, Button, Canvas, KgxIcon, Row, Text, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { QuestionPanel } from '../../privacy/panel.js';
import { mapPalette } from '../maps/palette.js';
import { subscribeMap } from '../maps/source.js';
import { downScale, drawMap, MAX_ZOOM, MIN_ZOOM, projector, type MapCamera } from '../maps/view.js';
import { latLonToWorldPx, worldPxToLatLon } from '../weather/tiles.js';
import { MapBar, MapCredit, ZoomControl } from './controls.js';
import { formatDistance } from './geo.js';
import { drawMe, drawPin, drawWay, pinAt, pinSpots, placePins, type PlacedPin } from './pins.js';
import type { LocatorSession, LocatorState } from './session.js';
import { SIGNS } from './signs.js';

/** Points of the canvas in a metre, at the middle of the map. */
const metreAt = (camera: MapCamera): number =>
  (256 * 2 ** camera.zoom) / (40_075_017 * Math.cos((camera.lat * Math.PI) / 180));

function languageOf(tag: string | undefined): string {
  const { language, script } = new Intl.Locale(tag ?? 'en').maximize();
  return language === 'zh' && script ? `zh-${script}` : language;
}

export function LocatorMap({
  session,
  state,
  sidebarInsetPx,
}: {
  readonly session: LocatorSession;
  readonly state: LocatorState;
  readonly sidebarInsetPx: number;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const { theme, viewport } = useKgxUi();
  const { reducedMotion } = viewport;
  const palette = React.useMemo(() => mapPalette(theme), [theme]);
  const language = languageOf(locale.preferredLanguages[0]);

  const [size, setSize] = React.useState({ width: 960, height: 680 });
  const [tick, setTick] = React.useState(0);

  const camRef = React.useRef<MapCamera>({
    lat: state.meKnown ? state.me.coord.lat : 30,
    lon: state.meKnown ? state.me.coord.lon : 0,
    zoom: state.meKnown ? 14 : MIN_ZOOM,
  });
  const targetCamRef = React.useRef<MapCamera | null>(null);
  const pinsRef = React.useRef<readonly PlacedPin[]>([]);
  const pointerRef = React.useRef({ x: 480, y: 340 });
  const pulseRef = React.useRef(0);
  const dragRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startCam: MapCamera;
    moved: boolean;
  } | null>(null);

  const entities = React.useMemo(() => {
    const base =
      state.tab === 'people'
        ? state.people
        : state.tab === 'devices'
          ? state.devices
          : state.tab === 'items'
            ? state.items
            : [];
    if (!state.selectedId || base.some((e) => e.id === state.selectedId)) return base;
    const extra = [...state.people, ...state.devices, ...state.items].find(
      (e) => e.id === state.selectedId,
    );
    return extra ? [...base, extra] : base;
  }, [state.devices, state.items, state.people, state.selectedId, state.tab]);

  // Draw again whenever more of the map has come.
  React.useEffect(() => subscribeMap(() => setTick((v) => v + 1)), []);

  // Fly smoothly whenever the user selects an entity, centers on Me, or activates Directions.
  React.useEffect(() => {
    if (!state.flyTarget) return;
    // The middle of what the sidebar leaves of the map.
    const nextZoom = state.flyZoom ?? Math.max(14, camRef.current.zoom);
    const pt = latLonToWorldPx(state.flyTarget.lat, state.flyTarget.lon, nextZoom);
    const shifted = worldPxToLatLon(
      pt.x - sidebarInsetPx / 2,
      pt.y - (state.selectedId ? 20 : 0),
      nextZoom,
    );
    if (reducedMotion) {
      camRef.current = { lat: shifted.lat, lon: shifted.lon, zoom: nextZoom };
      targetCamRef.current = null;
      setTick((v) => v + 1);
    } else {
      targetCamRef.current = { lat: shifted.lat, lon: shifted.lon, zoom: nextZoom };
    }
  }, [reducedMotion, sidebarInsetPx, state.flyTarget, state.flyToken, state.flyZoom]);

  // Flies to where the map was asked to go, and beats while a sound plays. At rest nothing runs.
  const sounding = state.activeChimeId !== null;
  React.useEffect(() => {
    if (reducedMotion) return;
    let frame = 0;
    let last = performance.now();
    const step = (now: number): void => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = targetCamRef.current;
      if (target) {
        const from = camRef.current;
        const part = 1 - Math.exp(-dt * 8.5);
        const [lat, lon, zoom] = [
          target.lat - from.lat,
          target.lon - from.lon,
          target.zoom - from.zoom,
        ];
        const there = Math.abs(lat) < 1e-5 && Math.abs(lon) < 1e-5 && Math.abs(zoom) < 0.01;
        camRef.current = there
          ? target
          : {
              lat: from.lat + lat * part,
              lon: from.lon + lon * part,
              zoom: from.zoom + zoom * part,
            };
        if (there) targetCamRef.current = null;
      }
      if (sounding) pulseRef.current = (pulseRef.current + dt * 0.62) % 1;
      setTick((v) => v + 1);
      if (targetCamRef.current || sounding) frame = requestAnimationFrame(step);
    };
    if (targetCamRef.current || sounding) frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion, sounding, state.flyToken]);

  const zoomBy = (delta: number): void => {
    targetCamRef.current = null;
    camRef.current = {
      ...camRef.current,
      zoom: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, camRef.current.zoom + delta)),
    };
    setTick((v) => v + 1);
  };

  const handlePointerDown = (e: HostSurfacePointerEvent): void => {
    if (e.fromControl) return;
    targetCamRef.current = null;
    e.setPointerCapture();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX - e.rect.left,
      startY: e.clientY - e.rect.top,
      startCam: { ...camRef.current },
      moved: false,
    };
  };

  const handlePointerMove = (e: HostSurfacePointerEvent): void => {
    const x = e.clientX - e.rect.left;
    const y = e.clientY - e.rect.top;
    pointerRef.current = { x, y };
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = x - drag.startX;
    const dy = y - drag.startY;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    const world = latLonToWorldPx(drag.startCam.lat, drag.startCam.lon, drag.startCam.zoom);
    const next = worldPxToLatLon(
      world.x - dx,
      world.y - dy * downScale(state.map3d),
      drag.startCam.zoom,
    );
    camRef.current = { lat: next.lat, lon: next.lon, zoom: drag.startCam.zoom };
    setTick((v) => v + 1);
  };

  const handlePointerUp = (e: HostSurfacePointerEvent): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.releasePointerCapture();
    dragRef.current = null;
    if (drag.moved) return;
    const pxX = e.clientX - e.rect.left;
    const pxY = e.clientY - e.rect.top;
    const pin = pinAt(pinsRef.current, pxX, pxY);
    if (pin) {
      session.select(pin.entity.id);
      return;
    }
    if (state.selectedId) session.select(null);
  };

  /** Two fingers move the map; pinched, or with a wheel, it comes closer to what is under the pointer. */
  const handleWheel = (e: HostSurfaceWheelEvent): void => {
    e.preventDefault();
    targetCamRef.current = null;
    const cam = camRef.current;
    const wheel = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 100);
    if (!e.zooms && !wheel) {
      const world = latLonToWorldPx(cam.lat, cam.lon, cam.zoom);
      const next = worldPxToLatLon(
        world.x + e.deltaX,
        world.y + e.deltaY * downScale(state.map3d),
        cam.zoom,
      );
      camRef.current = { lat: next.lat, lon: next.lon, zoom: cam.zoom };
      setTick((v) => v + 1);
      return;
    }
    const zoom = Math.max(
      MIN_ZOOM,
      Math.min(
        MAX_ZOOM,
        cam.zoom - Math.max(-0.6, Math.min(0.6, e.deltaY * (wheel ? 0.004 : 0.012))),
      ),
    );
    const dx = pointerRef.current.x - size.width / 2;
    const dy = (pointerRef.current.y - size.height / 2) * downScale(state.map3d);
    const grown = 2 ** (zoom - cam.zoom);
    const world = latLonToWorldPx(cam.lat, cam.lon, zoom);
    const next = worldPxToLatLon(world.x + dx * (grown - 1), world.y + dy * (grown - 1), zoom);
    camRef.current = { lat: next.lat, lon: next.lon, zoom };
    setTick((v) => v + 1);
  };

  const draw = (ctx: CanvasRenderingContext2D, width: number, height: number): void => {
    const camera = camRef.current;
    const at = { camera, width, height, tilted: state.map3d };
    const project = projector(at);
    const pins = placePins(entities, state.selectedId, project, { width, height });
    pinsRef.current = pins;
    const taken = pinSpots(pins);
    const more = drawMap({ ...at, ctx, look: state.mapStyle, palette, language, taken });
    const job = { ctx, theme, palette, metre: metreAt(camera) };
    if (state.route) drawWay(job, state.route, project);
    const { coord } = state.me;
    if (state.meKnown) drawMe(job, project(coord.lat, coord.lon), coord);
    for (const pin of pins) {
      const sounds = pin.entity.id === state.activeChimeId;
      drawPin(job, pin, sounds ? pulseRef.current : undefined);
    }
    if (more) requestAnimationFrame(() => setTick((v) => v + 1));
  };

  return (
    <Box
      dataKind="locator-map"
      onLayout={(measured) => {
        if (measured.width > 0 && measured.height > 0) {
          setSize((prev) =>
            prev.width === Math.round(measured.width) && prev.height === Math.round(measured.height)
              ? prev
              : { width: Math.round(measured.width), height: Math.round(measured.height) },
          );
        }
      }}
      onPointerDownEvent={handlePointerDown}
      onPointerMoveEvent={handlePointerMove}
      onPointerUpEvent={handlePointerUp}
      onWheelEvent={handleWheel}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
        material: new SolidMaterial(colorToken('background')),
        cursor: 'grab',
      }}
    >
      <Canvas
        width={size.width}
        height={size.height}
        aria-label={t('Locator')}
        onDraw={(ctx, drawSize) => {
          void tick;
          draw(ctx, drawSize.width, drawSize.height);
        }}
      />
      <MapCredit satellite={state.mapStyle !== 'explore'} left={sidebarInsetPx + 10} />
      <MapBar session={session} state={state} left={sidebarInsetPx} />
      <ZoomControl zoomBy={zoomBy} />

      {state.route && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { bottom: px(24), left: px(sidebarInsetPx + 14) },
            },
          }}
        >
          <QuestionPanel radiusPx={16} style={{ layout: { padding: insets(8, 10) } }}>
            <Row gapPx={10} align="center">
              <KgxIcon icon={SIGNS.car} size={17} color={colorToken('info')} />
              <Text size={12.5} weight={600}>
                {t('locRouteBanner', {
                  name: state.route.targetName,
                  dist: formatDistance(locale, state.route.distanceKm, t('locNearby')),
                  mins: state.route.etaMins,
                })}
              </Text>
              <Button size="sm" onClick={() => session.clearRoute()}>
                {t('locClearRoute')}
              </Button>
            </Row>
          </QuestionPanel>
        </Box>
      )}
    </Box>
  );
}
