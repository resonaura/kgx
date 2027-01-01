/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { MapRotation } from './stage/rotation.js';
import * as React from 'react';
import { GradientMaterial, insets, parseColorInput, pct, rgba } from '@kgx/ir';
import type {
  HostSurfacePinchEvent,
  HostSurfacePointerEvent,
  HostSurfaceWheelEvent,
} from '@kgx/host';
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
  const { ground, depth, dark, language, places, fonts, monochrome = false } = look;
  const whole: MapLook = React.useMemo(
    () => ({
      ground,
      depth,
      dark,
      language,
      places,
      monochrome,
      fonts: fonts ?? familiesOf(families),
    }),
    [ground, depth, dark, language, places, fonts, families, monochrome],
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
    if (held.turns) stage.turn(by.x * 0.28, -by.y * 0.35);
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
    if (event.button === 2) return props.onMenu?.(point);
    const before = clicked.current;
    const at = performance.now();
    clicked.current = { at, ...point };
    if (at - before.at < DOUBLE_MS && Math.hypot(point.x - before.x, point.y - before.y) < 8) {
      clicked.current = { at: 0, x: 0, y: 0 };
      // Apple Maps parity: double-click zooms in; Option+double-click zooms out.
      return stage.zoomBy(event.altKey ? -1 : 1, point, 320);
    }
    if (held.turns) return props.onMenu?.(point);
    props.onClick?.(stage.hit(point), point);
  };
  const wheel = (event: HostSurfaceWheelEvent): void => {
    event.preventDefault();
    event.stopPropagation?.();
    if (!stage) return;
    // Apple Maps parity: Option (or Shift) + two-finger scroll tilts 3D pitch & rotates bearing.
    if (event.altKey || event.shiftKey) {
      const size = event.deltaMode === 0 ? 0.35 : 6;
      stage.turn(-event.deltaX * size * 0.6, -event.deltaY * size);
      return;
    }
    // Use native hardware `precise` flag when available so fast trackpad swipes never hijack into zoom.
    const discreteMouseWheel =
      event.precise === false ||
      event.deltaMode !== 0 ||
      (event.precise === undefined &&
        event.deltaX === 0 &&
        Math.abs(event.deltaY) >= 100 &&
        (Math.abs(event.deltaY % 120) < 1 || Math.abs(event.deltaY % 100) < 1));
    if (!event.zooms && !discreteMouseWheel) {
      stage.pan({ x: -event.deltaX, y: -event.deltaY });
      return;
    }
    const box = origin.current;
    const around = { x: event.clientX - box.x, y: event.clientY - box.y };
    const levels =
      event.deltaMode !== 0
        ? event.deltaY * 0.14
        : event.deltaY * (discreteMouseWheel ? 0.004 : 0.011);
    stage.zoomBy(-Math.max(-0.85, Math.min(0.85, levels)), around, discreteMouseWheel ? 220 : 0);
  };
  const rotation = React.useMemo(() => new MapRotation(), [stage]);
  const pinch = (event: HostSurfacePinchEvent): void => {
    event.preventDefault();
    event.stopPropagation?.();
    if (!stage) return;
    origin.current = { x: event.rect.left, y: event.rect.top };
    if (event.phase === 'start') {
      rotation.reset();
      stage.hold();
      return;
    }
    if (event.phase !== 'move') return;
    const around = { x: event.clientX - event.rect.left, y: event.clientY - event.rect.top };
    const twist = rotation.move(event.rotation);
    if (event.delta !== 0 || twist !== 0) {
      stage.pinch(event.delta, twist, around);
    }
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
      onPinchEvent={pinch}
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
