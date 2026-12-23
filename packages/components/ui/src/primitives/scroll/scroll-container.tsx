/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { leftmostScroll, responsiveWidth, type HostBoxProps } from '@kgx/host';
import type { ScrollbarStyleSpec, ScrollbarVisibility, UiStyleSpec } from '@kgx/ir';
import { useKgxUi, type KgxUiContextValue } from '../context.js';
import { renderBoxWithRim } from '../rim.js';
import { KgxScrollbar } from './scrollbar.js';
import {
  EMPTY_SCROLL_METRICS,
  assignUnknownRef,
  resolveScrollableAxes,
  resolveScrollbarConfig,
  splitScrollContainerStyles,
  type ScrollMetrics,
  type ScrollViewportHandle,
} from './style-split.js';

interface ScrollOverlaySnapshot {
  readonly metrics: ScrollMetrics;
  readonly containerHovered: boolean;
  readonly scrollPulse: number;
}

class ScrollFrameStore {
  private snapshot: ScrollOverlaySnapshot = {
    metrics: EMPTY_SCROLL_METRICS,
    containerHovered: false,
    scrollPulse: 0,
  };
  private readonly listeners = new Set<() => void>();
  private rafId: number | null = null;
  private disposed = false;

  getSnapshot = (): ScrollOverlaySnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emitNow(): void {
    if (this.disposed) return;
    for (const listener of this.listeners) listener();
  }

  private scheduleEmit(): void {
    if (this.disposed) return;
    if (typeof requestAnimationFrame === 'undefined') {
      this.emitNow();
      return;
    }
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.emitNow();
    });
  }

  updateMetrics(next: ScrollMetrics, immediate: boolean, bumpPulse = false): void {
    const prev = this.snapshot;
    const same = metricsEqual(prev.metrics, next);
    if (same && !bumpPulse) return;
    this.snapshot = {
      metrics: same ? prev.metrics : next,
      containerHovered: prev.containerHovered,
      scrollPulse: bumpPulse ? prev.scrollPulse + 1 : prev.scrollPulse,
    };
    if (immediate) this.emitNow();
    else this.scheduleEmit();
  }

  setHovered(hovered: boolean): void {
    if (this.snapshot.containerHovered === hovered) return;
    this.snapshot = { ...this.snapshot, containerHovered: hovered };
    this.emitNow();
  }

  activate(): void {
    this.disposed = false;
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}

const SCROLLBAR_STYLE_ATTR = 'data-kgx-scrollbar-css';
const NATIVE_SCROLLBAR_HIDE_CSS = `:where([data-kgx-scroll-viewport='true'], [data-kgx-kind='scroll']) {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
:where([data-kgx-scroll-viewport='true'], [data-kgx-kind='scroll'])::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}
:where([data-kgx-kind='scrollbar-thumb-pill'], [data-kgx-kind='scrollbar-track']) {
  transition: width 180ms cubic-bezier(0.22, 1, 0.36, 1), height 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  :where([data-kgx-kind='scrollbar-thumb-pill'], [data-kgx-kind='scrollbar-track']) {
    transition: none;
  }
}`;

function ensureNativeScrollbarHiddenCss(doc: Document | null | undefined): void {
  if (!doc?.head) return;
  if (doc.head.querySelector(`style[${SCROLLBAR_STYLE_ATTR}]`)) return;
  const style = doc.createElement('style');
  style.setAttribute(SCROLLBAR_STYLE_ATTR, '1');
  style.textContent = NATIVE_SCROLLBAR_HIDE_CSS;
  doc.head.append(style);
}

/** KGX's own engine has no element and lays everything out from left to right. */
const leftEdge = (node: ScrollViewportHandle): number =>
  typeof Element !== 'undefined' && node instanceof Element ? leftmostScroll(node) : 0;

function readViewportMetrics(node: ScrollViewportHandle | null): ScrollMetrics {
  if (!node) return EMPTY_SCROLL_METRICS;
  return {
    vertical: {
      offset: Number(node.scrollTop) || 0,
      viewportSize: Number(node.clientHeight) || 0,
      contentSize: Number(node.scrollHeight) || 0,
    },
    horizontal: {
      offset: (Number(node.scrollLeft) || 0) - leftEdge(node),
      viewportSize: Number(node.clientWidth) || 0,
      contentSize: Number(node.scrollWidth) || 0,
    },
  };
}

function metricsEqual(a: ScrollMetrics, b: ScrollMetrics): boolean {
  return (
    Math.abs(a.vertical.offset - b.vertical.offset) < 0.5 &&
    Math.abs(a.vertical.viewportSize - b.vertical.viewportSize) < 0.5 &&
    Math.abs(a.vertical.contentSize - b.vertical.contentSize) < 0.5 &&
    Math.abs(a.horizontal.offset - b.horizontal.offset) < 0.5 &&
    Math.abs(a.horizontal.viewportSize - b.horizontal.viewportSize) < 0.5 &&
    Math.abs(a.horizontal.contentSize - b.horizontal.contentSize) < 0.5
  );
}

/** Isolated overlay subscriber so scroll events never re-render the scrolling viewport subtree. */
function ScrollbarsOverlay({
  store,
  axes,
  visibility,
  spec,
  onScrollVertical,
  onScrollHorizontal,
}: {
  readonly store: ScrollFrameStore;
  readonly axes: { readonly vertical: boolean; readonly horizontal: boolean };
  readonly visibility: ScrollbarVisibility;
  readonly spec: ScrollbarStyleSpec;
  readonly onScrollVertical: (offsetPx: number) => void;
  readonly onScrollHorizontal: (offsetPx: number) => void;
}): React.ReactElement | null {
  const snapshot = React.useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  if (visibility === 'hidden') return null;

  const { metrics, containerHovered, scrollPulse } = snapshot;
  const bothAxesOverflow =
    axes.vertical &&
    axes.horizontal &&
    metrics.vertical.contentSize > metrics.vertical.viewportSize + 1 &&
    metrics.horizontal.contentSize > metrics.horizontal.viewportSize + 1;

  return (
    <>
      {axes.vertical ? (
        <KgxScrollbar
          orientation="vertical"
          metrics={metrics.vertical}
          visibility={visibility}
          spec={spec}
          containerHovered={containerHovered}
          scrollPulse={scrollPulse}
          bothAxesScrollable={bothAxesOverflow}
          onScrollTo={onScrollVertical}
        />
      ) : null}
      {axes.horizontal ? (
        <KgxScrollbar
          orientation="horizontal"
          metrics={metrics.horizontal}
          visibility={visibility}
          spec={spec}
          containerHovered={containerHovered}
          scrollPulse={scrollPulse}
          bothAxesScrollable={bothAxesOverflow}
          onScrollTo={onScrollHorizontal}
        />
      ) : null}
    </>
  );
}

function EdgeOverlay({
  store,
  render,
}: {
  store: ScrollFrameStore;
  render: (metrics: ScrollMetrics) => React.ReactNode;
}) {
  const { metrics } = React.useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  return <>{render(metrics)}</>;
}

export interface CustomScrollFrameProps {
  readonly renderOverlay?: (metrics: ScrollMetrics) => React.ReactNode;
  readonly style?: UiStyleSpec;
  readonly axes: { readonly vertical: boolean; readonly horizontal: boolean };
  readonly visibility?: ScrollbarVisibility;
  readonly scrollbar?: ScrollbarStyleSpec;
  readonly hideScrollBar?: boolean;
  readonly hidden?: boolean;
  readonly externalRef?: React.Ref<unknown>;
  readonly onScroll?: () => void;
  readonly renderViewport: (
    viewportRef: React.Ref<unknown>,
    viewportStyle: UiStyleSpec,
    notifyScroll: () => void,
  ) => React.ReactElement;
}

/**
 * Non-scrolling outer frame wrapping any scrollable viewport (DOM, Native/WASM, or Mobile) with
 * theme-adapted animated overlay scrollbars without ever re-rendering the scrolling viewport.
 */
export function CustomScrollFrame({
  style,
  axes,
  visibility: visibilityProp,
  scrollbar: scrollbarProp,
  hideScrollBar,
  hidden,
  externalRef,
  renderOverlay,
  onScroll,
  renderViewport,
}: CustomScrollFrameProps): React.ReactElement {
  const ctx = useKgxUi();
  const viewportNodeRef = React.useRef<ScrollViewportHandle | null>(null);
  const lastFrameSizeRef = React.useRef<{ readonly width: number; readonly height: number } | null>(
    null,
  );
  const storeRef = React.useRef<ScrollFrameStore | null>(null);
  storeRef.current ??= new ScrollFrameStore();
  const store = storeRef.current;

  const onScrollRef = React.useRef(onScroll);
  onScrollRef.current = onScroll;

  const { visibility, spec } = resolveScrollbarConfig(
    style,
    responsiveWidth(ctx),
    visibilityProp,
    scrollbarProp,
    hideScrollBar,
  );
  const { frameStyle, viewportStyle } = splitScrollContainerStyles(
    style,
    responsiveWidth(ctx),
    axes,
  );

  const syncMetrics = React.useCallback(
    (immediate: boolean, bumpPulse = false) => {
      store.updateMetrics(readViewportMetrics(viewportNodeRef.current), immediate, bumpPulse);
    },
    [store],
  );

  React.useEffect(() => {
    store.activate();
    syncMetrics(true);
    return () => store.dispose();
  }, [store, syncMetrics]);

  const observerCleanupRef = React.useRef<(() => void) | null>(null);

  const attachViewportObservers = React.useCallback(
    (node: ScrollViewportHandle | null) => {
      observerCleanupRef.current?.();
      observerCleanupRef.current = null;
      if (!node) return;
      syncMetrics(true);
      if (typeof Element === 'undefined' || !(node instanceof Element)) return;
      ensureNativeScrollbarHiddenCss(node.ownerDocument);

      const observedChildren = new Set<Element>();
      const resizeObserver =
        typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => syncMetrics(false)) : null;
      if (resizeObserver) {
        resizeObserver.observe(node);
      }
      const syncObservedChildren = () => {
        if (!resizeObserver) return;
        const current = new Set(Array.from(node.children));
        for (const el of observedChildren) {
          if (!current.has(el)) {
            resizeObserver.unobserve(el);
            observedChildren.delete(el);
          }
        }
        for (const el of current) {
          if (!observedChildren.has(el)) {
            resizeObserver.observe(el);
            observedChildren.add(el);
          }
        }
      };
      syncObservedChildren();

      const mutationObserver =
        typeof MutationObserver !== 'undefined'
          ? new MutationObserver(() => {
              syncObservedChildren();
              syncMetrics(false);
            })
          : null;
      mutationObserver?.observe(node, { childList: true, subtree: true });

      const onWheel = () => syncMetrics(false, true);
      node.addEventListener('wheel', onWheel, { passive: true });
      observerCleanupRef.current = () => {
        node.removeEventListener('wheel', onWheel);
        mutationObserver?.disconnect();
        resizeObserver?.disconnect();
      };
    },
    [syncMetrics],
  );

  React.useEffect(() => {
    if (viewportNodeRef.current && !observerCleanupRef.current) {
      attachViewportObservers(viewportNodeRef.current);
    }
    return () => {
      observerCleanupRef.current?.();
      observerCleanupRef.current = null;
    };
  }, [attachViewportObservers]);

  const setViewportRef = React.useCallback(
    (node: unknown) => {
      const next = (node as ScrollViewportHandle | null) ?? null;
      const changed = viewportNodeRef.current !== next;
      viewportNodeRef.current = next;
      assignUnknownRef(externalRef, node);
      if (changed) attachViewportObservers(next);
      else if (next) syncMetrics(true);
    },
    [externalRef, attachViewportObservers, syncMetrics],
  );

  const notifyScroll = React.useCallback(() => {
    // Emit immediately on scroll events: DOM scroll events and WASM onScrollChange are already
    // frame-paced, so deferring via another rAF adds latency and halves scrollbar update rate.
    syncMetrics(true, true);
    onScrollRef.current?.();
  }, [syncMetrics]);

  const scrollAxisTo = React.useCallback(
    (axis: 'vertical' | 'horizontal', offsetPx: number) => {
      const node = viewportNodeRef.current;
      if (!node) return;
      if (typeof node.scrollTo === 'function') {
        node.scrollTo(
          axis === 'vertical'
            ? { top: offsetPx, behavior: 'auto' }
            : { left: offsetPx + leftEdge(node), behavior: 'auto' },
        );
      } else if (axis === 'vertical') {
        node.scrollTop = offsetPx;
      } else {
        node.scrollLeft = offsetPx + leftEdge(node);
      }
      syncMetrics(true);
    },
    [syncMetrics],
  );
  const scrollVerticalTo = React.useCallback(
    (pxOffset: number) => scrollAxisTo('vertical', pxOffset),
    [scrollAxisTo],
  );
  const scrollHorizontalTo = React.useCallback(
    (pxOffset: number) => scrollAxisTo('horizontal', pxOffset),
    [scrollAxisTo],
  );

  return renderBoxWithRim(
    {
      dataKind: 'scroll-frame',
      style: hidden
        ? { ...frameStyle, layout: { ...frameStyle.layout, display: 'none' } }
        : frameStyle,
      onPointerEnter: () => {
        store.setHovered(true);
        syncMetrics(true);
      },
      onPointerLeave: () => store.setHovered(false),
      onLayout: (size) => {
        const prev = lastFrameSizeRef.current;
        if (
          prev &&
          Math.abs(prev.width - size.width) < 0.5 &&
          Math.abs(prev.height - size.height) < 0.5
        ) {
          return;
        }
        lastFrameSizeRef.current = size;
        syncMetrics(false);
      },
      children: (
        <>
          {renderViewport(setViewportRef, viewportStyle, notifyScroll)}
          {renderOverlay && <EdgeOverlay store={store} render={renderOverlay} />}
          <ScrollbarsOverlay
            store={store}
            axes={axes}
            visibility={visibility}
            spec={spec}
            onScrollVertical={scrollVerticalTo}
            onScrollHorizontal={scrollHorizontalTo}
          />
        </>
      ),
    },
    ctx,
  );
}

/**
 * Renders any `HostBoxProps` container, automatically upgrading boxes with `overflow/overflowX/overflowY`
 * set to `'auto' | 'scroll'` into a custom overlay-scrollbar `CustomScrollFrame`.
 */
export function renderScrollableBox(
  props: HostBoxProps,
  ctx: KgxUiContextValue,
): React.ReactElement {
  if (props.dataAttrs?.['kgx-scroll-viewport'] === 'true') {
    return renderBoxWithRim(props, ctx);
  }
  const axes = resolveScrollableAxes(props.style, responsiveWidth(ctx));
  if (!axes.vertical && !axes.horizontal) {
    return renderBoxWithRim(props, ctx);
  }
  return (
    <CustomScrollFrame
      style={props.style}
      axes={axes}
      externalRef={props.boxRef}
      renderViewport={(viewportRef, viewportStyle, notifyScroll) =>
        renderBoxWithRim(
          {
            ...props,
            style: viewportStyle,
            boxRef: viewportRef,
            dataAttrs: { ...props.dataAttrs, 'kgx-scroll-viewport': 'true' },
            onScroll: (event) => {
              notifyScroll();
              props.onScroll?.(event);
            },
          },
          ctx,
        )
      }
    />
  );
}
