/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type {
  HostSurfacePointerEvent,
  SystemDialogHandle,
  SystemDialogHost,
  SystemDialogSpec,
} from '@kgx/host';
import {
  BackdropMaterial,
  colorToken,
  pct,
  px,
  SolidMaterial,
  type SurfaceMaterial,
  type UiStyleSpec,
  type UiTheme,
} from '@kgx/ir';
import { Box } from '../../elements.js';

/** Reads an explicit pixel `maxWidth` or `width` override from a `UiStyleSpec`, or returns `fallback`. */
export function readDialogMaxWidthPx(style: UiStyleSpec | undefined, fallback: number): number {
  const maxWidth = style?.layout?.maxWidth ?? style?.layout?.width;
  if (maxWidth && typeof maxWidth === 'object' && 'unit' in maxWidth && maxWidth.unit === 'px') {
    return maxWidth.value;
  }
  return fallback;
}

/** Reads an explicit pixel `height` or `maxHeight` override from a `UiStyleSpec`, or returns `fallback`. */
export function readDialogHeightPx(style: UiStyleSpec | undefined, fallback: number): number {
  const height = style?.layout?.height ?? style?.layout?.maxHeight;
  if (height && typeof height === 'object' && 'unit' in height && height.unit === 'px') {
    return height.value;
  }
  return fallback;
}

/**
 * Removes explicit outer width/height caps when a dialog renders inside its own independent OS
 * window so widening or resizing the window immediately reflows content across the full surface.
 */
export function stripIndependentDialogLimits(
  style: UiStyleSpec | undefined,
): UiStyleSpec | undefined {
  if (!style?.layout) return style;
  const { maxWidth: _mw, maxHeight: _mh, width: _w, height: _h, ...restLayout } = style.layout;
  return { ...style, layout: restLayout };
}

/** Matches the shell's frosted vibrancy material (`useWindowMaterial('vibrancy')`) for floating dialogs. */
export function createDialogVibrancyMaterial(
  theme: UiTheme,
  reducedTransparency: boolean,
): SurfaceMaterial {
  if (reducedTransparency) {
    return new SolidMaterial(colorToken('surfaceElevated'));
  }
  return new BackdropMaterial(
    {
      blurRadius: 34,
      saturation: 1.35,
      vibrancy: 'regular',
      tintColor: theme.color('glassSidebar'),
      noiseOpacity: 0.024,
    },
    { fallbackColor: theme.color('surfaceElevated') },
  );
}

const SystemDialogHostContext = React.createContext<SystemDialogHost | null>(null);

export interface SystemDialogHostProviderProps {
  readonly host: SystemDialogHost | null;
  readonly children?: React.ReactNode;
}

/** Provides the shell/OS floating dialog host so dialogs break free of calling app windows. */
export function SystemDialogHostProvider({
  host,
  children,
}: SystemDialogHostProviderProps): React.ReactElement {
  return (
    <SystemDialogHostContext.Provider value={host}>{children}</SystemDialogHostContext.Provider>
  );
}

export function useSystemDialogHost(): SystemDialogHost | null {
  return React.useContext(SystemDialogHostContext);
}

/** Registers a live dialog spec with the active `SystemDialogHost` (if any) without remounting on updates. */
export function useSystemDialogPortal(spec: SystemDialogSpec | null): boolean {
  const host = useSystemDialogHost();
  const activeIdRef = React.useRef<string | null>(null);
  React.useLayoutEffect(() => {
    if (!host) return undefined;
    if (spec === null) {
      if (activeIdRef.current !== null) {
        host.remove(activeIdRef.current);
        activeIdRef.current = null;
      }
      return undefined;
    }
    if (activeIdRef.current !== null && activeIdRef.current !== spec.id) {
      host.remove(activeIdRef.current);
    }
    activeIdRef.current = spec.id;
    host.upsert(spec);
    return undefined;
  });
  React.useLayoutEffect(
    () => () => {
      if (host && activeIdRef.current !== null) {
        host.remove(activeIdRef.current);
        activeIdRef.current = null;
      }
    },
    [host],
  );
  return host !== null;
}

export interface DialogDragOptions {
  readonly startMove?: () => void;
  readonly raise?: () => void;
  readonly disabled?: boolean;
}

const DRAG_THRESHOLD_PX = 4;

/** Allows dragging a floating dialog freely from any non-interactive surface area. */
export function useDialogDrag({ startMove, raise, disabled = false }: DialogDragOptions) {
  const [offset, setOffset] = React.useState<{ readonly x: number; readonly y: number }>({
    x: 0,
    y: 0,
  });
  const [dragging, setDragging] = React.useState(false);
  const offsetRef = React.useRef(offset);
  offsetRef.current = offset;
  const dragRef = React.useRef<{
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
    readonly originX: number;
    readonly originY: number;
    moving: boolean;
  } | null>(null);

  const endDrag = React.useCallback((event?: HostSurfacePointerEvent) => {
    const drag = dragRef.current;
    if (!drag || (event && drag.pointerId !== event.pointerId)) return;
    if (drag.moving) {
      event?.releasePointerCapture();
      setDragging(false);
    }
    dragRef.current = null;
  }, []);

  const onPointerDownEvent = React.useCallback(
    (event: HostSurfacePointerEvent) => {
      raise?.();
      if (disabled || event.button !== 0 || event.fromControl) return;
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: offsetRef.current.x,
        originY: offsetRef.current.y,
        moving: false,
      };
    },
    [disabled, raise],
  );

  const onPointerMoveEvent = React.useCallback(
    (event: HostSurfacePointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.moving) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        drag.moving = true;
        if (startMove) {
          dragRef.current = null;
          startMove();
          return;
        }
        event.setPointerCapture();
        setDragging(true);
      }
      const next = { x: drag.originX + dx, y: drag.originY + dy };
      offsetRef.current = next;
      setOffset(next);
    },
    [startMove],
  );

  const onPointerCancel = React.useCallback(() => endDrag(), [endDrag]);

  const handlers = React.useMemo(
    () => ({
      onPointerDownEvent,
      onPointerMoveEvent,
      onPointerUpEvent: endDrag,
      onPointerCancel,
    }),
    [onPointerDownEvent, onPointerMoveEvent, endDrag, onPointerCancel],
  );

  return { offset, dragging, handlers };
}

export interface DialogDragFrameProps {
  readonly handle?: SystemDialogHandle;
  readonly maxWidthPx?: number;
  readonly maxHeightPct?: number;
  readonly style?: UiStyleSpec;
  readonly children: React.ReactNode;
}

/** Persistent wrapper that keeps drag translation alive across dialog content re-renders. */
export function DialogDragFrame({
  handle,
  maxWidthPx,
  maxHeightPct,
  style,
  children,
}: DialogDragFrameProps): React.ReactElement {
  const independent = handle?.independent === true;
  const { offset, dragging, handlers } = useDialogDrag({
    startMove: handle?.startMove,
    raise: handle?.raise,
  });
  return (
    <Box
      dataKind="floating-dialog-frame"
      layerFrame
      {...handlers}
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          width: pct(100),
          ...(independent ? { height: pct(100), minHeight: px(0) } : {}),
          ...(maxWidthPx !== undefined && !independent ? { maxWidth: px(maxWidthPx) } : {}),
          ...(maxHeightPct !== undefined && !independent ? { maxHeight: pct(maxHeightPct) } : {}),
          ...(independent ? stripIndependentDialogLimits(style)?.layout : style?.layout),
        },
        ...(!independent && (offset.x !== 0 || offset.y !== 0)
          ? { transform: { translateX: offset.x, translateY: offset.y } }
          : {}),
        ...(dragging ? { selectNone: true } : {}),
        pointerEvents: 'auto',
      }}
    >
      {children}
    </Box>
  );
}
