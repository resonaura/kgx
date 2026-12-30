/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { GradientMaterial, insets, parseColorInput, pct, rgba } from '@kgx/ir';
import type { HostSurfacePointerEvent, HostSurfaceWheelEvent } from '@kgx/host';
import { Box, CanvasSurface, useKgxUi } from '@kgx/ui';
import { mapHost } from './library.js';
import {
  MapStage,
  type MapCamera,
  type MapHit,
  type MapInsets,
  type MapPoint,
} from './stage/stage.js';
import type { DrawPicture } from './stage/pictures.js';
import type { MapLook } from './style/compose.js';
import { spaceOf } from './style/sky.js';
import { NO_OVERLAY, type MapOverlay } from './style/overlay.js';

export interface MapViewProps {
  /** Letters are those of the theme when none are named. */
  readonly look: Omit<MapLook, 'fonts'> & { readonly fonts?: readonly string[] };
  /** Where the map looks from at first. It goes on from there by itself or by `onStage`. */
  readonly start: MapCamera;
  readonly overlay?: MapOverlay;
  readonly insets?: MapInsets;
  readonly ariaLabel: string;
  /** Draws the pictures of the marks. */
  readonly drawPicture?: DrawPicture;
  /** The map, once it is there, to move it and to ask it; `undefined` when it is gone. */
  readonly onStage?: (stage: MapStage | undefined) => void;
  readonly onClick?: (hit: MapHit | undefined, point: MapPoint) => void;
  readonly onMenu?: (point: MapPoint) => void;
  readonly onFail?: (error: unknown) => void;
}

const NO_INSETS: MapInsets = { top: 0, right: 0, bottom: 0, left: 0 };
/** So far a hand may shake in a click. */
const SLACK = 4;
const DOUBLE_MS = 320;

interface Hold {
  readonly id: number;
  readonly turns: boolean;
  readonly from: MapPoint;
  last: MapPoint;
  moved: boolean;
}

const familiesOf = (stack: string): readonly string[] =>
  stack
    .split(',')
    .map((name) => name.trim().replace(/^["']|["']$/g, ''))
    .filter((name) => name !== '');

/** What is behind the globe: the map leaves it clear. */
function spaceMaterial(look: Pick<MapLook, 'dark' | 'ground'>): GradientMaterial {
  const clear = rgba(0, 0, 0, 1);
  const [far, near] = spaceOf(look).map((color) => parseColorInput(color, clear));
  return new GradientMaterial(
    [
      { offset: 0, color: near ?? clear },
      { offset: 1, color: far ?? clear },
    ],
    0,
    'radial',
  );
}

/** A map that follows the hand, two fingers and the wheel, wherever KGX draws. */
export function MapView(props: MapViewProps): React.ReactElement {
  const { look, overlay = NO_OVERLAY, insets: room = NO_INSETS } = props;
  const { theme, viewport } = useKgxUi();
  const [stage, setStage] = React.useState<MapStage>();
  const [surface, setSurface] = React.useState<unknown>(null);
  const [size, setSize] = React.useState<{ width: number; height: number }>();
  const ratio = Math.max(1, Math.min(2, viewport.dpr));
  const families = theme.palette.fontFamilies.sans;
  // By its parts: the object is a new one with every drawing.
  const { ground, depth, dark, language, places, fonts } = look;
  const whole: MapLook = React.useMemo(
    () => ({ ground, depth, dark, language, places, fonts: fonts ?? familiesOf(families) }),
    [ground, depth, dark, language, places, fonts, families],
  );
  const now = React.useRef({ props, whole, size, ratio });
  now.current = { props, whole, size, ratio };

  const measured = size !== undefined;
  React.useEffect(() => {
    if (!surface || !measured) return;
    let over = false;
    let made: MapStage | undefined;
    mapHost()
      .then((host) => {
        const { props: asked, whole: at, size: box, ratio: sharp } = now.current;
        if (over || !box) return;
        made = new MapStage({
          host,
          surface,
          look: at,
          camera: asked.start,
          size: { ...box, ratio: sharp },
          ...(asked.drawPicture ? { draw: asked.drawPicture } : {}),
          report: (error) => now.current.props.onFail?.(error),
        });
        setStage(made);
        now.current.props.onStage?.(made);
      })
      .catch((error: unknown) => now.current.props.onFail?.(error));
    return () => {
      over = true;
      if (!made) return;
      now.current.props.onStage?.(undefined);
      setStage(undefined);
      made.end();
    };
  }, [surface, measured]);

  React.useEffect(() => stage?.setStill(viewport.reducedMotion), [stage, viewport.reducedMotion]);
  React.useEffect(() => {
    if (size) stage?.resize({ ...size, ratio });
  }, [stage, size, ratio]);
  React.useEffect(() => stage?.setLook(whole), [stage, whole]);
  React.useEffect(() => stage?.setOverlay(overlay), [stage, overlay]);
  React.useEffect(
    () =>
      stage?.setInsets({ top: room.top, right: room.right, bottom: room.bottom, left: room.left }),
    [stage, room.top, room.right, room.bottom, room.left],
  );

  const hold = React.useRef<Hold | null>(null);
  const clicked = React.useRef({ at: 0, x: 0, y: 0 });
  const pointOf = (event: HostSurfacePointerEvent): MapPoint => ({
    x: event.clientX - event.rect.left,
    y: event.clientY - event.rect.top,
  });

  const down = (event: HostSurfacePointerEvent): void => {
    if (event.fromControl || !stage) return;
    const point = pointOf(event);
    event.setPointerCapture();
    stage.hold();
    hold.current = {
      id: event.pointerId,
      turns: event.button === 2 || event.ctrlKey === true || event.altKey === true,
      from: point,
      last: point,
      moved: false,
    };
  };
  const move = (event: HostSurfacePointerEvent): void => {
    const held = hold.current;
    if (!held || held.id !== event.pointerId || !stage) return;
    const point = pointOf(event);
    if (!held.moved && Math.hypot(point.x - held.from.x, point.y - held.from.y) < SLACK) return;
    held.moved = true;
    const by = { x: point.x - held.last.x, y: point.y - held.last.y };
    held.last = point;
    if (held.turns) stage.turn(by.x * 0.45, -by.y * 0.35);
    else stage.drag(by, performance.now());
  };
  const up = (event: HostSurfacePointerEvent): void => {
    const held = hold.current;
    if (!held || held.id !== event.pointerId) return;
    hold.current = null;
    event.releasePointerCapture();
    if (!stage) return;
    if (held.moved) {
      if (!held.turns) stage.release(performance.now());
      return;
    }
    const point = held.from;
    if (event.button === 2 || held.turns) return props.onMenu?.(point);
    const before = clicked.current;
    const at = performance.now();
    clicked.current = { at, ...point };
    if (at - before.at < DOUBLE_MS && Math.hypot(point.x - before.x, point.y - before.y) < 8) {
      clicked.current = { at: 0, x: 0, y: 0 };
      return stage.zoomBy(1, point, 320);
    }
    props.onClick?.(stage.hit(point), point);
  };
  const wheel = (event: HostSurfaceWheelEvent): void => {
    event.preventDefault();
    if (!stage) return;
    // With Option held two fingers turn the map and lean it.
    if (event.altKey) {
      const size = event.deltaMode === 0 ? 0.3 : 6;
      stage.turn(-event.deltaX * size, -event.deltaY * size);
      return;
    }
    const steps = event.deltaMode !== 0 || (event.deltaX === 0 && Math.abs(event.deltaY) >= 100);
    if (!event.zooms && !steps) {
      stage.drag({ x: -event.deltaX, y: -event.deltaY }, performance.now());
      return;
    }
    const box = origin.current;
    const around = { x: event.clientX - box.x, y: event.clientY - box.y };
    const levels =
      event.deltaMode !== 0 ? event.deltaY * 0.12 : event.deltaY * (steps ? 0.0035 : 0.012);
    stage.zoomBy(-Math.max(-0.8, Math.min(0.8, levels)), around, steps ? 240 : 0);
  };
  // A wheel tells where it is on the screen and not in the map, so the pointer is asked.
  const origin = React.useRef<MapPoint>({ x: 0, y: 0 });
  const track = (event: HostSurfacePointerEvent): void => {
    origin.current = { x: event.rect.left, y: event.rect.top };
    move(event);
  };

  const material = React.useMemo(() => spaceMaterial({ dark, ground }), [dark, ground]);
  return (
    <Box
      dataKind="map"
      onPointerDownEvent={down}
      onPointerMoveEvent={track}
      onPointerUpEvent={up}
      onWheelEvent={wheel}
      style={{
        layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
        material,
        cursor: 'default',
      }}
    >
      <CanvasSurface
        contextKind="2d"
        ariaLabel={props.ariaLabel}
        onCanvasReady={setSurface}
        onLayout={({ width, height }) => {
          const next = { width: Math.round(width), height: Math.round(height) };
          if (next.width < 1 || next.height < 1) return;
          setSize((was) => (was?.width === next.width && was.height === next.height ? was : next));
        }}
        style={{ layout: { width: pct(100), height: pct(100) } }}
      />
    </Box>
  );
}
