/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostSurfacePointerEvent, HostSurfaceWheelEvent } from '@kgx/host';
import {
  Box,
  Button,
  Canvas,
  Glass,
  KgxIcon,
  Pressable,
  Row,
  Stack,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { formatDistance, latLonToWorldPx, subscribeLocatorTiles, worldPxToLatLon } from './geo.js';
import { drawLocatorMap, type MapCamera, type RenderedPin } from './map-draw.js';
import type { LocatorSession, LocatorState } from './session.js';
import type { MapStyle } from './types.js';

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
  const reducedMotion = viewport.reducedMotion;

  const [size, setSize] = React.useState({ width: 960, height: 680 });
  const [tick, setTick] = React.useState(0);
  const [styleOpen, setStyleOpen] = React.useState(false);

  const camRef = React.useRef<MapCamera>({
    lat: state.me.coord.lat,
    lon: state.me.coord.lon,
    zoom: 12,
  });
  const targetCamRef = React.useRef<MapCamera | null>(null);
  const pinsRef = React.useRef<readonly RenderedPin[]>([]);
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

  // Repaint promptly whenever map or satellite tiles finish decoding.
  React.useEffect(() => subscribeLocatorTiles(() => setTick((v) => v + 1)), []);

  // Fly smoothly whenever the user selects an entity, centers on Me, or activates Directions.
  React.useEffect(() => {
    if (!state.flyTarget) return;
    // Bias camera slightly left so the selected pin centers in the visible map area right of sidebar.
    const nextZoom = state.flyZoom ?? Math.max(12, camRef.current.zoom);
    const pt = latLonToWorldPx(state.flyTarget.lat, state.flyTarget.lon, nextZoom);
    const shifted = worldPxToLatLon(pt.x - sidebarInsetPx * 0.42, pt.y, nextZoom);
    if (reducedMotion) {
      camRef.current = { lat: shifted.lat, lon: shifted.lon, zoom: nextZoom };
      targetCamRef.current = null;
      setTick((v) => v + 1);
    } else {
      targetCamRef.current = { lat: shifted.lat, lon: shifted.lon, zoom: nextZoom };
    }
  }, [reducedMotion, sidebarInsetPx, state.flyTarget, state.flyToken, state.flyZoom]);

  // Smooth fly-to interpolation + subtle radar accuracy pulse loop.
  React.useEffect(() => {
    if (reducedMotion) return;
    let frameId = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let dirty = false;

      if (targetCamRef.current) {
        const cur = camRef.current;
        const dst = targetCamRef.current;
        const k = 1 - Math.exp(-dt * 8.5);
        const dLat = dst.lat - cur.lat;
        const dLon = dst.lon - cur.lon;
        const dZoom = dst.zoom - cur.zoom;
        if (Math.abs(dLat) < 1e-5 && Math.abs(dLon) < 1e-5 && Math.abs(dZoom) < 0.01) {
          camRef.current = dst;
          targetCamRef.current = null;
        } else {
          camRef.current = {
            lat: cur.lat + dLat * k,
            lon: cur.lon + dLon * k,
            zoom: cur.zoom + dZoom * k,
          };
        }
        dirty = true;
      }

      if (state.selectedId || state.activeChimeId) {
        pulseRef.current = (pulseRef.current + dt * 0.62) % 1;
        dirty = true;
      }

      if (dirty) setTick((v) => v + 1);
      frameId = requestAnimationFrame(step);
    };
    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [reducedMotion, state.activeChimeId, state.selectedId]);

  const zoomBy = (delta: number): void => {
    targetCamRef.current = null;
    camRef.current = {
      ...camRef.current,
      zoom: Math.max(3, Math.min(16, camRef.current.zoom + delta)),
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
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const x = e.clientX - e.rect.left;
    const y = e.clientY - e.rect.top;
    const dx = x - drag.startX;
    const dy = y - drag.startY;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    const world = latLonToWorldPx(drag.startCam.lat, drag.startCam.lon, drag.startCam.zoom);
    const next = worldPxToLatLon(
      world.x - dx,
      world.y - dy / (state.map3d ? 0.78 : 1),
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
    for (let i = pinsRef.current.length - 1; i >= 0; i--) {
      const pin = pinsRef.current[i]!;
      if (Math.hypot(pin.x - pxX, pin.y - pxY) <= pin.radius) {
        session.select(pin.id);
        return;
      }
    }
    if (state.selectedId) session.select(null);
  };

  const handleWheel = (e: HostSurfaceWheelEvent): void => {
    e.preventDefault();
    const step = e.deltaY > 0 ? -0.45 : 0.45;
    zoomBy(step);
  };

  const styleLabels: readonly { readonly id: MapStyle; readonly label: string }[] = [
    { id: 'explore', label: t('locMapExplore') },
    { id: 'satellite', label: t('locMapSatellite') },
    { id: 'hybrid', label: t('locMapHybrid') },
  ];

  const controlButtonStyle = {
    layout: {
      width: px(34),
      height: px(34),
      display: 'flex' as const,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
    },
    corners: corners(10, 'round'),
    material: new SolidMaterial(transparentColor),
    cursor: 'pointer' as const,
    states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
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
          pinsRef.current = drawLocatorMap({
            ctx,
            width: drawSize.width,
            height: drawSize.height,
            camera: camRef.current,
            style: state.mapStyle,
            map3d: state.map3d,
            theme,
            me: state.me.coord,
            entities,
            selectedId: state.selectedId,
            route: state.route,
            pulsePhase: reducedMotion ? 0.35 : pulseRef.current,
          });
        }}
      />

      {/* Active Directions Route Banner */}
      {state.route && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { bottom: px(14), left: px(sidebarInsetPx + 14) },
            },
          }}
        >
          <Glass paddingPx={8} radiusPx={14}>
            <Row gapPx={10} align="center">
              <KgxIcon name="compass" size={15} color={colorToken('accent')} />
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
          </Glass>
        </Box>
      )}

      {/* Floating Liquid Glass Map Controls (bottom-right) */}
      <Stack
        gapPx={8}
        align="end"
        style={{
          layout: {
            position: 'absolute',
            inset: { right: px(14), bottom: px(14) },
          },
        }}
      >
        {styleOpen && (
          <Glass paddingPx={6} radiusPx={14}>
            <Row gapPx={4}>
              {styleLabels.map((item) => {
                const active = state.mapStyle === item.id;
                return (
                  <Pressable
                    key={item.id}
                    ariaLabel={item.label}
                    ariaPressed={active}
                    onActivate={() => {
                      session.setMapStyle(item.id);
                      setStyleOpen(false);
                    }}
                    style={{
                      layout: { padding: insets(5, 10) },
                      corners: corners(9, 'round'),
                      material: new SolidMaterial(active ? colorToken('accent') : transparentColor),
                      cursor: 'pointer',
                    }}
                  >
                    <Text
                      size={11.5}
                      weight={600}
                      style={{
                        typography: {
                          color: active
                            ? colorToken('accentForeground')
                            : colorToken('textPrimary'),
                        },
                      }}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>
          </Glass>
        )}

        <Glass paddingPx={4} radiusPx={14}>
          <Stack gapPx={2} align="center">
            <Pressable
              ariaLabel={t('locCenterMe')}
              onActivate={() => session.centerOnMe()}
              style={controlButtonStyle}
            >
              <KgxIcon name="compass" size={16} color={colorToken('info')} />
            </Pressable>
            <Pressable
              ariaLabel={t('locToggle3d')}
              ariaPressed={state.map3d}
              onActivate={() => session.toggleMap3d()}
              style={{
                ...controlButtonStyle,
                material: new SolidMaterial(
                  state.map3d ? colorToken('accent', 0.24) : transparentColor,
                ),
              }}
            >
              <Text
                size={11}
                weight={700}
                style={{
                  typography: {
                    color: state.map3d ? colorToken('accent') : colorToken('textPrimary'),
                  },
                }}
              >
                {state.map3d ? '3D' : '2D'}
              </Text>
            </Pressable>
            <Pressable
              ariaLabel={t('locMapExplore')}
              ariaPressed={styleOpen}
              onActivate={() => setStyleOpen(!styleOpen)}
              style={{
                ...controlButtonStyle,
                material: new SolidMaterial(
                  styleOpen ? colorToken('selectionHighlight') : transparentColor,
                ),
              }}
            >
              <KgxIcon name="layers" size={16} color={colorToken('textPrimary')} />
            </Pressable>
            <Box
              style={{
                layout: { width: px(22), height: px(1), margin: insets(2, 0) },
                material: new SolidMaterial(colorToken('borderSubtle')),
              }}
            />
            <Pressable
              ariaLabel={t('locZoomIn')}
              onActivate={() => zoomBy(1)}
              style={controlButtonStyle}
            >
              <KgxIcon name="plus" size={16} color={colorToken('textPrimary')} />
            </Pressable>
            <Pressable
              ariaLabel={t('locZoomOut')}
              onActivate={() => zoomBy(-1)}
              style={controlButtonStyle}
            >
              <KgxIcon name="minus" size={16} color={colorToken('textPrimary')} />
            </Pressable>
          </Stack>
        </Glass>
      </Stack>
    </Box>
  );
}
