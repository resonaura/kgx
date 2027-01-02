/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type * as React from 'react';
import {
  pct,
  px,
  resolveStyleForViewport,
  type ScrollbarStyleSpec,
  type ScrollbarVisibility,
  type UiStyleSpec,
} from '@kgx/ir';

export interface ScrollAxisMetrics {
  readonly offset: number;
  readonly viewportSize: number;
  readonly contentSize: number;
}

export interface ScrollMetrics {
  readonly vertical: ScrollAxisMetrics;
  readonly horizontal: ScrollAxisMetrics;
}

export interface ScrollViewportHandle {
  scrollTop?: number;
  scrollLeft?: number;
  readonly clientWidth?: number;
  readonly clientHeight?: number;
  readonly scrollWidth?: number;
  readonly scrollHeight?: number;
  scrollTo?: (options: { left?: number; top?: number; behavior?: 'auto' | 'smooth' }) => void;
  observeContent?: (listener: () => void) => () => void;
  addEventListener?: (
    type: string,
    listener: EventListener,
    options?: AddEventListenerOptions,
  ) => void;
  removeEventListener?: (type: string, listener: EventListener) => void;
}

export const EMPTY_SCROLL_METRICS: ScrollMetrics = {
  vertical: { offset: 0, viewportSize: 0, contentSize: 0 },
  horizontal: { offset: 0, viewportSize: 0, contentSize: 0 },
};

const SCROLL_OVERFLOW = new Set(['auto', 'scroll']);

/** Detects which scroll axes are active from a resolved or responsive `UiStyleSpec`. */
export function resolveScrollableAxes(
  style: UiStyleSpec | undefined,
  viewportWidth: number,
): { readonly vertical: boolean; readonly horizontal: boolean } {
  if (!style?.layout) return { vertical: false, horizontal: false };
  const resolved = resolveStyleForViewport(style, viewportWidth);
  const layout = resolved.layout;
  if (!layout) return { vertical: false, horizontal: false };
  const baseScroll = SCROLL_OVERFLOW.has(layout.overflow ?? '');
  const vertical =
    layout.overflowY !== undefined ? SCROLL_OVERFLOW.has(layout.overflowY) : baseScroll;
  const horizontal =
    layout.overflowX !== undefined ? SCROLL_OVERFLOW.has(layout.overflowX) : baseScroll;
  return { vertical, horizontal };
}

/** Merges scrollbar visibility & appearance overrides from `style.layout` and component props. */
export function resolveScrollbarConfig(
  style: UiStyleSpec | undefined,
  viewportWidth: number,
  visibilityProp?: ScrollbarVisibility,
  scrollbarProp?: ScrollbarStyleSpec,
  hideScrollBar?: boolean,
): { readonly visibility: ScrollbarVisibility; readonly spec: ScrollbarStyleSpec } {
  const resolved = style ? resolveStyleForViewport(style, viewportWidth) : undefined;
  const layoutSpec = resolved?.layout?.scrollbar;
  const spec: ScrollbarStyleSpec = { ...layoutSpec, ...scrollbarProp };
  const visibility: ScrollbarVisibility =
    visibilityProp ??
    scrollbarProp?.visibility ??
    resolved?.layout?.scrollbarVisibility ??
    layoutSpec?.visibility ??
    (hideScrollBar ? 'hidden' : 'whenScrolling');
  return { visibility, spec };
}

/** Splits container chrome (`frameStyle`) from scrollable interior (`viewportStyle`). */
export function splitScrollContainerStyles(
  style: UiStyleSpec | undefined,
  viewportWidth: number,
  axes: { readonly vertical: boolean; readonly horizontal: boolean },
): { readonly frameStyle: UiStyleSpec; readonly viewportStyle: UiStyleSpec } {
  const resolved = resolveStyleForViewport(style ?? {}, viewportWidth);
  const layout = resolved.layout ?? {};

  const frameLayout: UiStyleSpec['layout'] = {
    display: layout.display === 'inline-flex' ? 'inline-flex' : 'flex',
    // The viewport grows along the frame, so that is the side it scrolls to. In a column a rail
    // would ask for height, and on a phone it gets all that the page around it has.
    direction: axes.horizontal && !axes.vertical ? 'row' : 'column',
    alignItems: 'stretch',
    ...(layout.alignSelf ? { alignSelf: layout.alignSelf } : {}),
    ...(layout.margin ? { margin: layout.margin } : {}),
    ...(layout.width ? { width: layout.width } : {}),
    ...(layout.minWidth
      ? { minWidth: layout.minWidth }
      : axes.horizontal && layout.flexGrow
        ? { minWidth: px(0) }
        : {}),
    ...(layout.maxWidth ? { maxWidth: layout.maxWidth } : {}),
    ...(layout.height ? { height: layout.height } : {}),
    ...(layout.minHeight
      ? { minHeight: layout.minHeight }
      : axes.vertical && layout.flexGrow
        ? { minHeight: px(0) }
        : {}),
    ...(layout.maxHeight ? { maxHeight: layout.maxHeight } : {}),
    ...(layout.flexGrow !== undefined ? { flexGrow: layout.flexGrow } : {}),
    ...(layout.flexShrink !== undefined ? { flexShrink: layout.flexShrink } : {}),
    position: layout.position ?? 'relative',
    ...(layout.inset ? { inset: layout.inset } : {}),
    ...(layout.zIndex !== undefined ? { zIndex: layout.zIndex } : {}),
    ...(layout.aspectRatio !== undefined ? { aspectRatio: layout.aspectRatio } : {}),
    ...(layout.contain ? { contain: layout.contain } : {}),
    overflow: 'hidden',
  };

  const frameStyle: UiStyleSpec = {
    layout: frameLayout,
    ...(resolved.material ? { material: resolved.material } : {}),
    ...(resolved.mask ? { mask: resolved.mask } : {}),
    ...(resolved.border ? { border: resolved.border } : {}),
    ...(resolved.glassRim !== undefined ? { glassRim: resolved.glassRim } : {}),
    ...(resolved.corners ? { corners: resolved.corners } : {}),
    ...(resolved.shadows ? { shadows: resolved.shadows } : {}),
    ...(resolved.shadowPulse ? { shadowPulse: resolved.shadowPulse } : {}),
    ...(resolved.transform ? { transform: resolved.transform } : {}),
    ...(resolved.opacity !== undefined ? { opacity: resolved.opacity } : {}),
    ...(resolved.cursor ? { cursor: resolved.cursor } : {}),
    ...(resolved.pointerEvents ? { pointerEvents: resolved.pointerEvents } : {}),
    ...(resolved.states ? { states: resolved.states } : {}),
  };

  const overflowX = axes.horizontal ? (layout.overflowX ?? 'auto') : 'hidden';
  const overflowY = axes.vertical ? (layout.overflowY ?? 'auto') : 'hidden';
  const viewportStyle: UiStyleSpec = {
    layout: {
      display: layout.display === 'grid' ? 'grid' : 'flex',
      direction: layout.direction ?? (axes.horizontal && !axes.vertical ? 'row' : 'column'),
      ...(layout.wrap ? { wrap: layout.wrap } : {}),
      ...(layout.alignItems ? { alignItems: layout.alignItems } : {}),
      ...(layout.justifyContent ? { justifyContent: layout.justifyContent } : {}),
      ...(layout.justifyItems ? { justifyItems: layout.justifyItems } : {}),
      ...(layout.gap ? { gap: layout.gap } : {}),
      ...(layout.rowGap ? { rowGap: layout.rowGap } : {}),
      ...(layout.columnGap ? { columnGap: layout.columnGap } : {}),
      ...(layout.gridColumns !== undefined ? { gridColumns: layout.gridColumns } : {}),
      ...(layout.gridMinColumnWidth ? { gridMinColumnWidth: layout.gridMinColumnWidth } : {}),
      ...(layout.padding ? { padding: layout.padding } : {}),
      width: pct(100),
      ...(layout.height ? { height: pct(100) } : {}),
      minWidth: px(0),
      minHeight: px(0),
      // The frame has taken its share already; the same share of the frame would be a share of it.
      ...(layout.maxWidth && layout.maxWidth.unit !== 'pct' ? { maxWidth: layout.maxWidth } : {}),
      ...(layout.maxHeight && layout.maxHeight.unit !== 'pct'
        ? { maxHeight: layout.maxHeight }
        : {}),
      flexGrow: 1,
      flexShrink: 1,
      overflowX,
      overflowY,
    },
    ...(resolved.typography ? { typography: resolved.typography } : {}),
    ...(resolved.selectNone !== undefined ? { selectNone: resolved.selectNone } : {}),
  };

  return { frameStyle, viewportStyle };
}

/** Assigns a React callback ref or mutable ref object cleanly. */
export function assignUnknownRef<T>(ref: React.Ref<unknown> | undefined, value: T | null): void {
  if (!ref) return;
  if (typeof ref === 'function') {
    ref(value);
    return;
  }
  if (typeof ref === 'object' && 'current' in ref) {
    (ref as { current: unknown }).current = value;
  }
}
