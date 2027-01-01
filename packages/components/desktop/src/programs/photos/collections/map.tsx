/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  resolveColorToCss,
  type HostSurfacePinchEvent,
  type HostSurfacePointerEvent,
} from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Canvas, Pressable, Text, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import {
  CONTINENT_POLYGONS,
  fitWorldMapViewport,
  projectLonLat,
  type MapViewport,
} from '../../clock/world-map-data.js';
import { ViewerPill, ViewerTool } from '../../viewer/tool.js';
import { faceOf } from '../library/times.js';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { Nothing } from '../view/cards.js';
import { PhotoPicture } from '../view/picture.js';

const PIN = 58;
const CLOSEST = 40;

interface Looked {
  readonly zoom: number;
  /** The middle of what is seen, in parts of the whole map. */
  readonly x: number;
  readonly y: number;
}

function viewportOf({ zoom, x, y }: Looked, width: number, height: number): MapViewport {
  const fit = fitWorldMapViewport(width, height);
  const [mapW, mapH] = [fit.mapW * zoom, fit.mapH * zoom];
  return { mapW, mapH, offsetX: width / 2 - x * mapW, offsetY: height / 2 - y * mapH };
}

/** Land and water under photos. It is in the program, and nobody is asked where they were taken. */
function Land({ look, width, height }: { look: Looked; width: number; height: number }) {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const css = (value: Parameters<typeof resolveColorToCss>[0]): string =>
        resolveColorToCss(value, theme, false);
      const map = viewportOf(look, width, height);
      ctx.fillStyle = css(colorToken('surfaceSecondary'));
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = css(colorToken('surfaceElevated'));
      ctx.strokeStyle = css(colorToken('border'));
      ctx.lineWidth = 0.8;
      for (const polygon of CONTINENT_POLYGONS) {
        ctx.beginPath();
        for (const [at, [lon, lat]] of polygon.entries()) {
          const [x, y] = projectLonLat(lon, lat, map);
          if (at === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    },
    [theme, look, width, height],
  );
  return (
    <Canvas
      width={width}
      height={height}
      onDraw={draw}
      aria-label={t('Map')}
      style={{ layout: { width: px(width), height: px(height) } }}
    />
  );
}

interface Pin {
  readonly x: number;
  readonly y: number;
  readonly photos: readonly LibraryPhoto[];
}

/** Photos whose pins would lie on each other share one. */
function pinsOf(photos: readonly LibraryPhoto[], map: MapViewport): readonly Pin[] {
  const pins: { x: number; y: number; photos: LibraryPhoto[] }[] = [];
  for (const photo of photos) {
    const place = photo.shot?.place;
    if (!place) continue;
    const [x, y] = projectLonLat(place.longitude, place.latitude, map);
    const near = pins.find((pin) => Math.hypot(pin.x - x, pin.y - y) < PIN);
    if (near) near.photos.push(photo);
    else pins.push({ x, y, photos: [photo] });
  }
  return pins;
}

/** The place of one photo, small. */
export function PlacePreview({
  photo,
  width,
  height,
}: {
  readonly photo: LibraryPhoto;
  readonly width: number;
  readonly height: number;
}): React.ReactElement | null {
  const place = photo.shot?.place;
  const look = React.useMemo((): Looked | null => {
    if (!place) return null;
    const [x, y] = projectLonLat(place.longitude, place.latitude, {
      offsetX: 0,
      offsetY: 0,
      mapW: 1,
      mapH: 1,
    });
    return { zoom: 6, x, y };
  }, [place]);
  if (!look) return null;
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(width),
          height: px(height),
          overflow: 'hidden',
          flexShrink: 0,
        },
        corners: corners(10, 'round'),
      }}
    >
      <Land look={look} width={width} height={height} />
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(width / 2 - 6), top: px(height / 2 - 6) },
            width: px(12),
            height: px(12),
          },
          corners: corners(6, 'round'),
          material: new SolidMaterial(colorToken('accent')),
          border: { width: 2, style: 'solid', color: colorToken('surfaceElevated') },
        }}
      />
    </Box>
  );
}

const HOME: Looked = { zoom: 1, x: 0.5, y: 0.5 };
const within = (part: number): number => Math.max(0, Math.min(1, part));

/** Where the photos were taken. */
export function PhotoMap({
  session,
  photos,
}: {
  readonly session: PhotosSession;
  readonly photos: readonly LibraryPhoto[];
}): React.ReactElement {
  const t = useTranslation();
  const [room, setRoom] = React.useState({ width: 0, height: 0 });
  const [look, setLook] = React.useState(HOME);
  const held = React.useRef<{ x: number; y: number; look: Looked } | null>(null);
  const pointer = React.useRef<readonly [x: number, y: number] | null>(null);
  const { width, height } = room;
  const map = viewportOf(look, width, height);
  const pins = pinsOf(photos, map);

  /** Goes nearer, or away, and what is under the pointer stays there. */
  const zoom = (by: number, x = width / 2, y = height / 2): void => {
    setLook((before) => {
      const next = Math.max(1, Math.min(CLOSEST, before.zoom * by));
      const old = viewportOf(before, width, height);
      const [partX, partY] = [(x - old.offsetX) / old.mapW, (y - old.offsetY) / old.mapH];
      const fit = fitWorldMapViewport(width, height);
      return {
        zoom: next,
        x: within(partX + (width / 2 - x) / (fit.mapW * next)),
        y: within(partY + (height / 2 - y) / (fit.mapH * next)),
      };
    });
  };
  const press = ({ x, y, photos: own }: Pin): void => {
    if (own.length === 1 || look.zoom >= CLOSEST) return session.open(own[0]?.id ?? null);
    zoom(2.6, x, y);
  };

  if (photos.length === 0)
    return (
      <Nothing icon="compass" title={t('No Places Yet')}>
        {t('Photos whose camera wrote down where they were taken appear on the map.')}
      </Nothing>
    );
  return (
    <Box
      onLayout={setRoom}
      onPointerDownEvent={(event: HostSurfacePointerEvent) => {
        if (event.fromControl === true) return;
        event.setPointerCapture();
        held.current = { x: event.clientX, y: event.clientY, look };
      }}
      onPointerMoveEvent={(event: HostSurfacePointerEvent) => {
        pointer.current = [event.clientX - event.rect.left, event.clientY - event.rect.top];
        const { current } = held;
        if (!current) return;
        setLook({
          ...current.look,
          x: within(current.look.x - (event.clientX - current.x) / map.mapW),
          y: within(current.look.y - (event.clientY - current.y) / map.mapH),
        });
      }}
      onPointerUpEvent={() => {
        held.current = null;
      }}
      onPinchEvent={(event: HostSurfacePinchEvent) => {
        event.preventDefault();
        event.stopPropagation?.();
        if (event.phase !== 'move' || event.delta === 0) return;
        const x = event.clientX - event.rect.left;
        const y = event.clientY - event.rect.top;
        pointer.current = [x, y];
        zoom(Math.exp(event.delta * 1.25), x, y);
      }}
      onWheelEvent={(event) => {
        event.preventDefault();
        zoom(Math.exp(-event.deltaY * 0.004), ...(pointer.current ?? []));
      }}
      style={{
        layout: {
          position: 'relative',
          flexGrow: 1,
          minHeight: px(0),
          width: pct(100),
          overflow: 'hidden',
        },
        cursor: 'grab',
      }}
    >
      {width > 0 && <Land look={look} width={width} height={height} />}
      {pins
        .filter(({ x, y }) => x > -PIN && y > -PIN && x < width + PIN && y < height + PIN)
        .map((pin) => {
          const face = faceOf(pin.photos);
          const count = t('Photos: {count}', { count: pin.photos.length });
          return (
            <Pressable
              key={pin.photos[0]?.id}
              ariaLabel={[pin.photos[0]?.locationLabel, count].filter(Boolean).join(', ')}
              onActivate={() => press(pin)}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(pin.x - PIN / 2), top: px(pin.y - PIN / 2) },
                  width: px(PIN),
                  height: px(PIN),
                  padding: insets(0),
                  overflow: 'hidden',
                },
                corners: corners(12, 'superellipse', 1.3),
                border: { width: 3, style: 'solid', color: colorToken('surfaceElevated') },
                shadows: [
                  { offsetX: 0, offsetY: 4, blurRadius: 14, color: colorToken('shadow', 0.3) },
                ],
              }}
            >
              {face && <PhotoPicture session={session} photo={face} />}
              {pin.photos.length > 1 && (
                <Box
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { right: px(3), bottom: px(3) },
                      padding: insets(1, 6),
                    },
                    corners: corners(99, 'round'),
                    material: new SolidMaterial(colorToken('accent')),
                  }}
                >
                  <Text
                    size={11}
                    weight={700}
                    style={{ typography: { color: colorToken('accentForeground') } }}
                  >
                    {String(pin.photos.length)}
                  </Text>
                </Box>
              )}
            </Pressable>
          );
        })}
      <Box style={{ layout: { position: 'absolute', inset: { right: px(14), bottom: px(14) } } }}>
        <ViewerPill>
          <ViewerTool label={t('Zoom Out')} icon="minus" onPress={() => zoom(1 / 1.8)} />
          <ViewerTool label={t('Zoom In')} icon="plus" onPress={() => zoom(1.8)} />
        </ViewerPill>
      </Box>
    </Box>
  );
}
