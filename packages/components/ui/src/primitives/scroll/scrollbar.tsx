/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { scrollbarContract } from '@kgx/contracts';
import {
  SolidMaterial,
  colorToken,
  corners,
  px,
  type ScrollbarStyleSpec,
  type ScrollbarVisibility,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import { SkinRim, useSkin } from '../../design/skin.js';
import { useKgxUi } from '../context.js';
import { renderBoxWithRim } from '../rim.js';
import type { ScrollFrameStore } from './store.js';
import type { ScrollAxisMetrics } from './style-split.js';
import { computeThumbGeometry } from './thumb.js';

export interface ScrollbarProps {
  readonly orientation: 'vertical' | 'horizontal';
  readonly metrics: ScrollAxisMetrics;
  readonly visibility?: ScrollbarVisibility;
  readonly spec?: ScrollbarStyleSpec;
  readonly containerHovered?: boolean;
  readonly scrollPulse?: number;
  readonly bothAxesScrollable?: boolean;
  /** Where the viewport is right now: the thumb follows it without a render for every step. */
  readonly live?: Pick<ScrollFrameStore, 'getSnapshot' | 'subscribe'>;
  /** The name of the viewport, for platforms where the thumb can follow it on its own. */
  readonly scrollId?: string;
  readonly onScrollTo: (offsetPx: number) => void;
}

const DEFAULT_INSET_PX = 2;
const DEFAULT_CORNER_CLEARANCE_PX = 14;
const DEFAULT_HIDE_DELAY_MS = 1200;
const DEFAULT_LEAVE_GRACE_MS = 180;
const DEFAULT_MIN_THUMB_PX = 28;
const THUMB_GRAB_PADDING_PX = 6;

function defaultMizuTrackStyle(cornersSpec: NonNullable<UiStyleSpec['corners']>): UiStyleSpec {
  return {
    corners: cornersSpec,
    material: new SolidMaterial(colorToken('surfaceElevated', 0.22)),
  };
}

function defaultMizuThumbStyle(
  state: 'idle' | 'hover' | 'active',
  cornersSpec: NonNullable<UiStyleSpec['corners']>,
): UiStyleSpec {
  const alpha = state === 'active' ? 0.85 : state === 'hover' ? 0.64 : 0.42;
  const token = state === 'active' ? 'accent' : state === 'hover' ? 'textPrimary' : 'textSecondary';
  return {
    corners: cornersSpec,
    material: new SolidMaterial(colorToken(token, alpha)),
    border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
  };
}

function eventAxisCoord(
  event: HostSurfacePointerEvent,
  orientation: 'vertical' | 'horizontal',
): { readonly global: number; readonly local: number } {
  if (orientation === 'vertical') {
    return { global: event.clientY, local: event.clientY - event.rect.top };
  }
  return { global: event.clientX, local: event.clientX - event.rect.left };
}

/** Theme-aware animated custom overlay scrollbar with thumb drag and track-click jump. */
export function KgxScrollbar({
  orientation,
  metrics: given,
  visibility = 'whenScrolling',
  spec,
  containerHovered = false,
  scrollPulse = 0,
  bothAxesScrollable = false,
  live,
  scrollId,
  onScrollTo,
}: ScrollbarProps): React.ReactElement | null {
  const ctx = useKgxUi();
  const metrics = live?.getSnapshot().metrics[orientation] ?? given;
  const thumbLayer = React.useRef<HostMotionLayerHandle | null>(null);
  const awakeRef = React.useRef(false);
  const [hovered, setHovered] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [scrollAwake, setScrollAwake] = React.useState(scrollPulse > 0);
  const lastOffsetRef = React.useRef<number>(metrics.offset);
  const lastPulseRef = React.useRef<number>(0);
  const hideTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragRef = React.useRef<{
    readonly startCoord: number;
    readonly startOffset: number;
    readonly travelPx: number;
    readonly maxScroll: number;
  } | null>(null);

  const intentState: 'idle' | 'hover' | 'active' = dragging ? 'active' : hovered ? 'hover' : 'idle';
  const skin = useSkin(scrollbarContract.name, { state: intentState });
  const source = skin.design?.source;
  const themeId = source
    ? source.kind === 'kgx.theme-preset'
      ? source.theme.id
      : source.id
    : undefined;
  const classicDensity = themeId === 'classic' || themeId === 'luna' || themeId === 'base';

  const baseSize = Math.max(2, spec?.sizePx ?? (classicDensity ? 9 : 5));
  const expandedSize = Math.max(
    baseSize,
    spec?.expandedSizePx ?? (classicDensity ? baseSize + 2 : baseSize + 4),
  );
  const insetPx = Math.max(0, spec?.insetPx ?? DEFAULT_INSET_PX);
  const endInsetPx = bothAxesScrollable ? insetPx + DEFAULT_CORNER_CLEARANCE_PX : insetPx;
  const minThumbPx = Math.max(12, spec?.minThumbLengthPx ?? DEFAULT_MIN_THUMB_PX);
  const hideDelayMs = Math.max(120, spec?.hideDelayMs ?? DEFAULT_HIDE_DELAY_MS);
  const isExpanded = dragging || hovered;
  const hitThickness = Math.max(expandedSize + insetPx * 2, 12);

  const trackLength = Math.max(0, metrics.viewportSize - insetPx - endInsetPx);
  const geometry = (axis: ScrollAxisMetrics) => computeThumbGeometry(axis, trackLength, minThumbPx);
  const geo = geometry(metrics);
  const placed = React.useRef(geo.thumbOffset);
  if (!thumbLayer.current) placed.current = geo.thumbOffset; // A new thumb starts there.
  const along = (thumbOffset: number) =>
    orientation === 'vertical' ? { y: thumbOffset } : { x: thumbOffset };
  const placeThumb = (thumbOffset: number) => {
    if (placed.current === thumbOffset || !thumbLayer.current) return;
    placed.current = thumbOffset;
    thumbLayer.current.set(along(thumbOffset));
  };
  awakeRef.current = scrollAwake;

  const followRef = React.useRef<() => void>(() => {});
  followRef.current = () => {
    const now = live?.getSnapshot();
    if (!now) return;
    const { offset } = now.metrics[orientation];
    const scrolled = Math.abs(offset - lastOffsetRef.current) > 0.5;
    if (!scrolled && now.scrollPulse === lastPulseRef.current) return;
    lastOffsetRef.current = offset;
    lastPulseRef.current = now.scrollPulse;
    if (scrolled) placeThumb(geometry(now.metrics[orientation]).thumbOffset);
    if (visibility !== 'whenScrolling' && visibility !== 'hover') return;
    if (!awakeRef.current) {
      awakeRef.current = true;
      setScrollAwake(true);
    }
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setScrollAwake(false), hideDelayMs);
  };
  React.useEffect(() => live?.subscribe(() => followRef.current()), [live]);
  React.useLayoutEffect(() => placeThumb(geo.thumbOffset));

  React.useEffect(() => {
    if (live) return;
    const prevOffset = lastOffsetRef.current;
    const prevPulse = lastPulseRef.current;
    lastOffsetRef.current = metrics.offset;
    lastPulseRef.current = scrollPulse;
    if (visibility !== 'whenScrolling' && visibility !== 'hover') return;
    if (Math.abs(metrics.offset - prevOffset) > 0.5 || scrollPulse !== prevPulse) {
      setScrollAwake(true);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(() => setScrollAwake(false), hideDelayMs);
    }
  }, [live, metrics.offset, scrollPulse, visibility, hideDelayMs]);

  React.useEffect(() => {
    if (hovered || dragging) {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      if (visibility === 'whenScrolling') setScrollAwake(true);
      return;
    }
    if (visibility === 'whenScrolling' && scrollAwake) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(() => setScrollAwake(false), hideDelayMs);
    }
  }, [hovered, dragging, visibility, scrollAwake, hideDelayMs]);

  React.useEffect(
    () => () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
    },
    [],
  );

  const applyDragCoord = React.useCallback(
    (coord: number) => {
      const active = dragRef.current;
      if (!active || active.travelPx <= 0) return;
      const next =
        active.startOffset + ((coord - active.startCoord) / active.travelPx) * active.maxScroll;
      onScrollTo(Math.max(0, Math.min(active.maxScroll, next)));
    },
    [onScrollTo],
  );

  const handleEnter = React.useCallback(() => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setHovered(true);
  }, []);

  const handleLeave = React.useCallback(() => {
    if (dragRef.current) return;
    if (leaveTimerRef.current) clearTimeout(leaveTimerRef.current);
    leaveTimerRef.current = setTimeout(() => {
      leaveTimerRef.current = null;
      if (!dragRef.current) setHovered(false);
    }, DEFAULT_LEAVE_GRACE_MS);
  }, []);

  if (visibility === 'hidden' || !geo.scrollable) return null;

  const isVisible =
    visibility === 'always' ||
    dragging ||
    hovered ||
    (visibility === 'hover' && (containerHovered || scrollAwake)) ||
    (visibility === 'whenScrolling' && scrollAwake);

  const customCorners = spec?.radiusPx !== undefined ? corners(spec.radiusPx, 'round') : undefined;
  const fallbackCorners = customCorners ?? corners(999, 'round');
  const visualThickness = isExpanded ? expandedSize : baseSize;
  const trackThickness = isExpanded || visibility === 'always' ? expandedSize : baseSize;
  const trackVisible =
    isVisible && (isExpanded || visibility === 'always' || Boolean(spec?.trackColor));
  const motionMs = ctx.viewport.reducedMotion ? 0 : isVisible ? 180 : 300;
  const effectiveRimRadius = spec?.radiusPx ?? Math.max(2, Math.ceil(visualThickness / 2));

  // Tight edge hit-zone matches the expanded scrollbar footprint so hover aligns with visuals.
  const hitTrackStyle: UiStyleSpec = {
    layout: {
      position: 'absolute',
      zIndex: 6,
      ...(orientation === 'vertical'
        ? {
            inset: { top: px(insetPx), right: px(0), bottom: px(endInsetPx) },
            width: px(hitThickness),
          }
        : {
            inset: { left: px(insetPx), bottom: px(0), right: px(endInsetPx) },
            height: px(hitThickness),
          }),
    },
    pointerEvents: 'auto',
    selectNone: true,
    cursor: isVisible ? 'pointer' : 'default',
  };

  const trackBase = skin.style('track', defaultMizuTrackStyle(fallbackCorners));
  const visualTrackStyle: UiStyleSpec = {
    ...trackBase,
    layout: {
      ...trackBase.layout,
      position: 'absolute',
      ...(orientation === 'vertical'
        ? {
            inset: { top: px(0), right: px(insetPx), bottom: px(0) },
            width: px(trackThickness),
          }
        : {
            inset: { left: px(0), bottom: px(insetPx), right: px(0) },
            height: px(trackThickness),
          }),
    },
    ...(customCorners ? { corners: customCorners } : {}),
    ...(spec?.trackColor ? { material: new SolidMaterial(spec.trackColor) } : {}),
    opacity: trackVisible ? 1 : 0,
    transitionMs: motionMs,
    pointerEvents: 'none',
  };

  // The track takes the presses, so the thumb may be moved by its layer alone.
  const thumbPositionStyle: UiStyleSpec = {
    layout: {
      position: 'absolute',
      ...(orientation === 'vertical'
        ? {
            inset: { top: px(0), right: px(insetPx) },
            width: px(expandedSize),
            height: px(geo.thumbLength),
          }
        : {
            inset: { left: px(0), bottom: px(insetPx) },
            height: px(expandedSize),
            width: px(geo.thumbLength),
          }),
    },
    cursor: isVisible ? 'grab' : 'default',
    selectNone: true,
  };

  const overrideColor =
    intentState === 'active'
      ? (spec?.thumbActiveColor ?? spec?.thumbColor)
      : intentState === 'hover'
        ? (spec?.thumbHoverColor ?? spec?.thumbColor)
        : spec?.thumbColor;
  const thumbBase = skin.style('thumb', defaultMizuThumbStyle(intentState, fallbackCorners));
  // True width/height animation keeps border-radius: 999px circular at every frame (no elliptical squish).
  const thumbVisualStyle: UiStyleSpec = {
    ...thumbBase,
    layout: {
      ...thumbBase.layout,
      position: 'absolute',
      ...(orientation === 'vertical'
        ? {
            inset: { top: px(0), right: px(0), bottom: px(0) },
            width: px(visualThickness),
          }
        : {
            inset: { left: px(0), right: px(0), bottom: px(0) },
            height: px(visualThickness),
          }),
    },
    ...(customCorners ? { corners: customCorners } : {}),
    ...(overrideColor ? { material: new SolidMaterial(overrideColor) } : {}),
    opacity: isVisible ? 1 : 0,
    transitionMs: motionMs,
    pointerEvents: 'none',
  };

  const beginDrag = (event: HostSurfacePointerEvent, startOffset: number) => {
    const travelPx = Math.max(0, geo.trackLength - geo.thumbLength);
    if (travelPx <= 0) return;
    event.preventDefault?.();
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    try {
      event.setPointerCapture();
    } catch {
      // Synthetic pointer events in unit tests may not have an active pointerId.
    }
    const { global } = eventAxisCoord(event, orientation);
    dragRef.current = {
      startCoord: global,
      startOffset,
      travelPx,
      maxScroll: geo.maxScroll,
    };
    setHovered(true);
    setScrollAwake(true);
    setDragging(true);
  };

  const handleTrackPress = (event: HostSurfacePointerEvent) => {
    const now = live?.getSnapshot().metrics[orientation] ?? metrics;
    const { thumbOffset } = geometry(now);
    const { local } = eventAxisCoord(event, orientation);
    if (
      local >= thumbOffset - THUMB_GRAB_PADDING_PX &&
      local <= thumbOffset + geo.thumbLength + THUMB_GRAB_PADDING_PX
    ) {
      beginDrag(event, now.offset);
      return;
    }
    const travelPx = Math.max(1, geo.trackLength - geo.thumbLength);
    const targetThumbStart = Math.max(0, Math.min(travelPx, local - geo.thumbLength / 2));
    const nextOffset = (targetThumbStart / travelPx) * geo.maxScroll;
    onScrollTo(nextOffset);
    beginDrag(event, nextOffset);
  };

  const handleMove = (event: HostSurfacePointerEvent) => {
    if (!dragRef.current) return;
    applyDragCoord(eventAxisCoord(event, orientation).global);
  };

  const endDrag = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
  };

  const percentValue = geo.maxScroll > 0 ? Math.round((metrics.offset / geo.maxScroll) * 100) : 0;

  return renderBoxWithRim(
    {
      role: 'scrollbar',
      ariaLabel: `${orientation === 'vertical' ? 'Vertical' : 'Horizontal'} scrollbar (${percentValue}%)`,
      dataKind: 'scrollbar',
      dataAttrs: {
        orientation,
        state: intentState,
        visibility,
        visible: isVisible ? 'true' : 'false',
      },
      style: hitTrackStyle,
      onPointerEnter: handleEnter,
      onPointerLeave: handleLeave,
      onPointerDownEvent: handleTrackPress,
      onPointerMoveEvent: handleMove,
      onPointerUpEvent: endDrag,
      onPointerCancel: endDrag,
      children: (
        <>
          {renderBoxWithRim(
            {
              ariaHidden: true,
              dataKind: 'scrollbar-track',
              dataAttrs: { orientation, state: intentState },
              style: visualTrackStyle,
            },
            ctx,
          )}
          {renderBoxWithRim(
            {
              dataKind: 'scrollbar-thumb',
              follows: scrollId
                ? {
                    scrollId,
                    axis: orientation,
                    travelPx: geo.trackLength - geo.thumbLength,
                  }
                : undefined,
              motionLayer: along(geo.thumbOffset),
              motionLayerRef: thumbLayer,
              dataAttrs: { orientation, state: intentState },
              style: thumbPositionStyle,
              children: renderBoxWithRim(
                {
                  ariaHidden: true,
                  dataKind: 'scrollbar-thumb-pill',
                  dataAttrs: { orientation, state: intentState },
                  style: thumbVisualStyle,
                  children: (
                    <SkinRim
                      skin={skin}
                      preset="pill"
                      opacity={isExpanded ? 0.65 : 0.42}
                      radiusPx={effectiveRimRadius}
                    />
                  ),
                },
                ctx,
              ),
            },
            ctx,
          )}
        </>
      ),
    },
    ctx,
  );
}

export { KgxScrollbar as Scrollbar };
