/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Pressable, Row, Stack, VectorGraphic } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { CloseButton } from '../../kit/button/close.js';
import { useControllable } from '../../kit/controllable.js';
import { useSay } from '../../provider/language.js';

export interface MapViewport {
  readonly center: readonly [number, number]; // [lng, lat]
  readonly zoom: number;
}

interface MapCtx {
  readonly center: readonly [number, number];
  readonly zoom: number;
  readonly width: number;
  readonly height: number;
  readonly project: (lng: number, lat: number) => { readonly x: number; readonly y: number };
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly resetNorth: () => void;
}

const MapContext = React.createContext<MapCtx | null>(null);

function projectEquirect(
  lng: number,
  lat: number,
  center: readonly [number, number],
  zoom: number,
  width: number,
  height: number,
): { readonly x: number; readonly y: number } {
  const scale = Math.pow(2, zoom) * 1.4;
  const x = width / 2 + (lng - center[0]) * scale;
  const y = height / 2 - (lat - center[1]) * scale;
  return { x, y };
}

export interface MapProps {
  readonly id?: string;
  readonly center?: readonly [number, number];
  readonly zoom?: number;
  readonly viewport?: MapViewport;
  readonly onViewportChange?: (viewport: MapViewport) => void;
  readonly width?: number;
  readonly height?: number;
  readonly isLoading?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function MapRoot({
  id,
  center = [-122.4194, 37.7749],
  zoom = 3,
  viewport: controlledViewport,
  onViewportChange,
  width = 480,
  height = 280,
  className,
  style,
  children,
}: MapProps): React.ReactElement {
  const t = useSay();
  const { theme } = useKgxUi();
  const [viewport, setViewport] = useControllable<MapViewport>(
    controlledViewport,
    { center, zoom },
    onViewportChange,
  );
  const [size, setSize] = React.useState({ width, height });

  const project = React.useCallback(
    (lng: number, lat: number) =>
      projectEquirect(lng, lat, viewport.center, viewport.zoom, size.width, size.height),
    [size.height, size.width, viewport.center, viewport.zoom],
  );

  const zoomIn = () => setViewport({ ...viewport, zoom: Math.min(18, viewport.zoom + 1) });
  const zoomOut = () => setViewport({ ...viewport, zoom: Math.max(1, viewport.zoom - 1) });
  const resetNorth = () => setViewport({ center, zoom });

  return (
    <MapContext.Provider
      value={{
        center: viewport.center,
        zoom: viewport.zoom,
        width: size.width,
        height: size.height,
        project,
        zoomIn,
        zoomOut,
        resetNorth,
      }}
    >
      <Box
        id={id}
        role="region"
        ariaLabel={t('Interactive map')}
        className={className}
        dataKind="map"
        onLayout={(s) => {
          if (s.width > 0 && s.height > 0) setSize(s);
        }}
        style={composeStyles(
          {
            layout: {
              position: 'relative',
              width: pct(100),
              height: px(height),
              overflow: 'hidden',
            },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: colorToken('border') },
          },
          style,
        )}
      >
        <Box
          ariaHidden
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            pointerEvents: 'none',
            opacity: 0.35,
          }}
        >
          <VectorGraphic
            viewWidth={size.width}
            viewHeight={size.height}
            width={size.width}
            height={size.height}
            stroke="currentColor"
            strokeWidth={0.75}
            lines={[
              { x1: 0, y1: size.height * 0.25, x2: size.width, y2: size.height * 0.25 },
              { x1: 0, y1: size.height * 0.5, x2: size.width, y2: size.height * 0.5 },
              { x1: 0, y1: size.height * 0.75, x2: size.width, y2: size.height * 0.75 },
              { x1: size.width * 0.25, y1: 0, x2: size.width * 0.25, y2: size.height },
              { x1: size.width * 0.5, y1: 0, x2: size.width * 0.5, y2: size.height },
              { x1: size.width * 0.75, y1: 0, x2: size.width * 0.75, y2: size.height },
            ]}
            ariaHidden
          />
        </Box>
        {children}
      </Box>
    </MapContext.Provider>
  );
}

export function MapMarker({
  latitude,
  longitude,
  'aria-label': ownAriaLabel,
  onClick,
  className,
  style,
  children,
}: {
  readonly latitude: number;
  readonly longitude: number;
  readonly draggable?: boolean;
  readonly 'aria-label'?: string;
  readonly onClick?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Map marker');
  const map = React.useContext(MapContext);
  const pos = map ? map.project(longitude, latitude) : { x: 0, y: 0 };
  return (
    <Pressable
      ariaLabel={ariaLabel}
      className={className}
      dataKind="map-marker"
      onActivate={onClick}
      style={composeStyles(
        {
          layout: { position: 'absolute', inset: { left: px(pos.x), top: px(pos.y) }, zIndex: 5 },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          transform: { translateX: -8, translateY: -8 },
          cursor: onClick ? 'pointer' : 'default',
        },
        style,
      )}
    >
      {children ?? <MapMarkerDot />}
    </Pressable>
  );
}

export function MapMarkerDot({
  className,
  style,
}: {
  readonly color?: string;
  readonly ringColor?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="map-marker-dot"
      style={composeStyles(
        {
          layout: { width: px(14), height: px(14) },
          material: new SolidMaterial(colorToken('accent')),
          corners: corners(999, 'round'),
          border: { width: 2, style: 'solid', color: rgba(255, 255, 255, 1) },
        },
        style,
      )}
    />
  );
}

export function MapPopup({
  latitude,
  longitude,
  closeButton = true,
  onClose,
  className,
  style,
  children,
}: {
  readonly latitude: number;
  readonly longitude: number;
  readonly closeButton?: boolean;
  readonly closeButtonLabel?: string;
  readonly onClose?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const { theme } = useKgxUi();
  const map = React.useContext(MapContext);
  const pos = map ? map.project(longitude, latitude) : { x: 40, y: 40 };
  return (
    <Row
      align="start"
      gapPx={8}
      className={className}
      dataKind="map-popup"
      style={composeStyles(
        {
          layout: {
            position: 'absolute',
            inset: { left: px(pos.x + 12), top: px(Math.max(8, pos.y - 12)) },
            padding: insets(8, 10),
            zIndex: 10,
          },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(theme.palette.radii.panel),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      <Box>{children}</Box>
      {closeButton && <CloseButton size="sm" aria-label={t('Close popup')} onPress={onClose} />}
    </Row>
  );
}

export function MapControls({
  className,
  style,
}: {
  readonly position?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const map = React.useContext(MapContext);
  return (
    <Stack
      gapPx={4}
      className={className}
      dataKind="map-controls"
      style={composeStyles(
        { layout: { position: 'absolute', inset: { right: px(10), top: px(10) }, zIndex: 15 } },
        style,
      )}
    >
      <Pressable
        ariaLabel={t('Zoom in')}
        onActivate={() => map?.zoomIn()}
        style={{
          layout: {
            width: px(28),
            height: px(28),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(6),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          cursor: 'pointer',
        }}
      >
        <KgxIcon name="plus" size={14} />
      </Pressable>
      <Pressable
        ariaLabel={t('Zoom out')}
        onActivate={() => map?.zoomOut()}
        style={{
          layout: {
            width: px(28),
            height: px(28),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(6),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          cursor: 'pointer',
        }}
      >
        <KgxIcon name="minus" size={14} />
      </Pressable>
    </Stack>
  );
}

export function MapRoute({
  coordinates,
  width = 2,
}: {
  readonly coordinates: readonly (readonly [number, number])[];
  readonly color?: string;
  readonly width?: number;
  readonly opacity?: number;
}): React.ReactElement | null {
  const map = React.useContext(MapContext);
  if (!map || coordinates.length < 2) return null;
  const pts = coordinates.map(([lng, lat]) => map.project(lng, lat));
  const d = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  return (
    <Box
      ariaHidden
      style={{
        layout: { position: 'absolute', inset: insets(0) },
        pointerEvents: 'none',
        typography: { color: colorToken('accent') },
      }}
    >
      <VectorGraphic
        viewWidth={map.width}
        viewHeight={map.height}
        width={map.width}
        height={map.height}
        fill="none"
        stroke="currentColor"
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
        paths={[{ d, fill: 'none' }]}
        ariaHidden
      />
    </Box>
  );
}

export function MapArc({
  coordinates,
  width = 2,
}: {
  readonly coordinates: readonly [readonly [number, number], readonly [number, number]];
  readonly color?: string;
  readonly width?: number;
}): React.ReactElement | null {
  return <MapRoute coordinates={coordinates} width={width} />;
}

export function MapClusterLayer({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <>{children}</>;
}

export const Map = Object.assign(MapRoot, {
  Marker: MapMarker,
  MarkerDot: MapMarkerDot,
  Popup: MapPopup,
  Controls: MapControls,
  Route: MapRoute,
  Arc: MapArc,
  ClusterLayer: MapClusterLayer,
});
