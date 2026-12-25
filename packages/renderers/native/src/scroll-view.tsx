/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useMemo, useRef } from 'react';
import {
  useKazumiGX,
  useScrollController,
  type EventPayload,
  type PublicInstance,
  type StyleDesc,
} from '@kgx/react';
import type { RenderContext } from '@kgx/host';
import type { HostScrollViewProps } from '@kgx/host';
import {
  assignRef,
  type KgxScrollHandle,
  type KgxScrollIntoViewOptions,
  type KgxScrollToOptions,
} from '@kgx/host';
import {
  DEFAULT_SCROLL_SHADOW_SIZE_PX,
  DEFAULT_SCROLL_SHADOW_TRANSITION_MS,
  resolveScrollShadowEdges,
} from '@kgx/host';
import { overscrollStyle } from './overscroll.js';
import { textScope } from './text.js';
import { GONE } from './gone.js';
import { styleFor } from './style.js';

const SMOOTH_SCROLL_MS = 220;
const SMOOTH_FRAME_MS = 16;
const scrollListeners = new Set<() => void>();

/** Subscribes floating KazumiGX popovers to re-evaluate placement when any ScrollView scrolls. */
export function subscribeKgxScroll(listener: () => void): () => void {
  scrollListeners.add(listener);
  return () => {
    scrollListeners.delete(listener);
  };
}

function emitKgxScroll(): void {
  for (const listener of scrollListeners) listener();
}

function toNativeScrollCoord(positiveOffset: number): number {
  const clamped = Math.max(0, positiveOffset);
  return clamped === 0 ? 0 : -clamped;
}

function extractInstanceId(target: unknown): number | undefined {
  if (typeof target !== 'object' || target === null || !('id' in target)) return undefined;
  const id = (target as { id?: unknown }).id;
  return typeof id === 'number' && Number.isFinite(id) ? id : undefined;
}

function invokeNativeScrollIntoView(target: unknown): boolean {
  if (typeof target !== 'object' || target === null || !('scrollIntoView' in target)) {
    return false;
  }
  const fn = (target as { scrollIntoView?: unknown }).scrollIntoView;
  if (typeof fn !== 'function') return false;
  (fn as () => void)();
  return true;
}

/** Compiles `HostScrollViewProps` into a KazumiGX native `StyleDesc` with fade scroll shadows. */
export function buildKgxScrollViewStyle(
  props: HostScrollViewProps,
  context: RenderContext,
  resolvedScrollId?: string,
): StyleDesc {
  const {
    id,
    style,
    orientation = 'vertical',
    shadowSizePx,
    edges,
    transitionMs,
    overscrollBehavior,
    scrollPolicy,
    scrollId,
    hidden,
    isEnabled = true,
  } = props;
  const resolvedShadowSize =
    shadowSizePx === undefined ? DEFAULT_SCROLL_SHADOW_SIZE_PX : shadowSizePx;
  const resolvedEdges = resolveScrollShadowEdges(orientation, edges);
  const effectiveTransitionMs = context.viewport.reducedMotion
    ? 0
    : Math.max(0, Math.round(transitionMs ?? DEFAULT_SCROLL_SHADOW_TRANSITION_MS));
  const scrollShadow =
    isEnabled && resolvedShadowSize > 0 && resolvedEdges.activeEdges.length > 0
      ? {
          enabled: true,
          mode: 'fade' as const,
          size: resolvedShadowSize,
          transitionMs: effectiveTransitionMs,
          edges: [...resolvedEdges.activeEdges],
        }
      : undefined;
  const baseStyle = styleFor(style, context);

  return {
    ...baseStyle,
    display: 'flex',
    flexDirection: baseStyle.flexDirection ?? (orientation === 'horizontal' ? 'row' : 'column'),
    overflowX:
      props.scrollPolicy === 'both'
        ? (baseStyle.overflowX ?? 'scroll')
        : orientation === 'horizontal'
          ? 'scroll'
          : 'hidden',
    overflowY:
      props.scrollPolicy === 'both'
        ? (baseStyle.overflowY ?? 'scroll')
        : orientation === 'horizontal'
          ? 'hidden'
          : 'scroll',
    scrollbarColor: undefined,
    overscrollBehavior: overscrollBehavior ?? 'contain',
    scrollPolicy: scrollPolicy ?? (orientation === 'horizontal' ? 'horizontal' : 'vertical'),
    scrollId: resolvedScrollId ?? scrollId ?? id,
    overscroll: overscrollStyle(props.overscroll, context, overscrollBehavior),
    ...(scrollShadow ? { scrollShadow } : {}),
    flexShrink: 1,
    ...(hidden || style?.layout?.display === 'none' ? GONE : {}),
  };
}

/** KazumiGX native scroll container with smooth fade shadows and a `KgxScrollHandle` ref API. */
export function KgxScrollView({
  props,
  context,
}: {
  readonly props: HostScrollViewProps;
  readonly context: RenderContext;
}) {
  const { id, scrollId, role, ariaLabel, children, onScroll, scrollRef } = props;

  const { renderer } = useKazumiGX();
  const controller = useScrollController(scrollId ?? id);
  const divRef = useRef<PublicInstance | null>(null);
  const contentListeners = useRef(new Set<() => void>()).current;
  const lastOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reducedMotionRef = useRef(context.viewport.reducedMotion);
  reducedMotionRef.current = context.viewport.reducedMotion;

  const cancelAnimation = () => {
    if (animTimerRef.current !== null) {
      clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
  };

  const cancelRetry = () => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  };

  useEffect(
    () => () => {
      cancelAnimation();
      cancelRetry();
    },
    [],
  );

  const handle = useMemo<KgxScrollHandle>(() => {
    const applyNativeScroll = (nx: number, ny: number): void => {
      lastOffsetRef.current = { x: Math.max(0, -nx), y: Math.max(0, -ny) };
      if (controller.scrollTo(nx, ny)) return;
      const elementId = divRef.current?.id;
      if (elementId !== undefined) renderer?.scrollTo?.(elementId, nx, ny);
    };

    const readFallbackOffsets = (): { x: number; y: number } => {
      const elementId = divRef.current?.id;
      const nativeOff = elementId !== undefined ? renderer?.getScrollOffset?.(elementId) : null;
      if (Array.isArray(nativeOff) && nativeOff.length >= 2) {
        return {
          x: Math.max(0, -(Number(nativeOff[0]) || 0)),
          y: Math.max(0, -(Number(nativeOff[1]) || 0)),
        };
      }
      return lastOffsetRef.current;
    };

    const scrollTo = (optionsOrLeft: KgxScrollToOptions | number, topArg?: number): void => {
      cancelAnimation();
      const opts: KgxScrollToOptions =
        typeof optionsOrLeft === 'number'
          ? { left: optionsOrLeft, top: topArg ?? 0, behavior: 'instant' }
          : optionsOrLeft;

      const state = controller.getState();
      const fallbackOff = state ? null : readFallbackOffsets();
      const currentLeft = state ? Math.max(0, -(state.offsetX ?? 0)) : (fallbackOff?.x ?? 0);
      const currentTop = state ? Math.max(0, -(state.offsetY ?? 0)) : (fallbackOff?.y ?? 0);
      const maxX = state?.maxX ?? Number.POSITIVE_INFINITY;
      const maxY = state?.maxY ?? Number.POSITIVE_INFINITY;
      const rawLeft = opts.left !== undefined ? Math.max(0, opts.left) : currentLeft;
      const rawTop = opts.top !== undefined ? Math.max(0, opts.top) : currentTop;
      const targetLeft = Number.isFinite(maxX) ? Math.min(rawLeft, maxX) : rawLeft;
      const targetTop = Number.isFinite(maxY) ? Math.min(rawTop, maxY) : rawTop;

      const smooth = opts.behavior === 'smooth' && !reducedMotionRef.current;
      const dx = targetLeft - currentLeft;
      const dy = targetTop - currentTop;
      if (!smooth || (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)) {
        applyNativeScroll(toNativeScrollCoord(targetLeft), toNativeScrollCoord(targetTop));
        emitKgxScroll();
        return;
      }

      const startAt = Date.now();
      const step = () => {
        const elapsed = Date.now() - startAt;
        const progress = Math.min(1, elapsed / SMOOTH_SCROLL_MS);
        const eased = 1 - (1 - progress) ** 3;
        applyNativeScroll(
          toNativeScrollCoord(currentLeft + dx * eased),
          toNativeScrollCoord(currentTop + dy * eased),
        );
        emitKgxScroll();
        if (progress < 1) {
          animTimerRef.current = setTimeout(step, SMOOTH_FRAME_MS);
        } else {
          animTimerRef.current = null;
        }
      };
      step();
    };

    const tryScrollElementIntoView = (
      target: unknown,
      opts: KgxScrollIntoViewOptions,
      allowRetry: boolean,
    ): boolean => {
      const axis = opts.axis ?? 'x';
      const align = opts.align ?? 'center';
      const behavior = opts.behavior ?? 'instant';
      const targetId = extractInstanceId(target);
      const containerId = divRef.current?.id;
      // An element far outside of the view is not painted, but it has a place all the same.
      const targetBounds =
        targetId !== undefined
          ? (renderer?.getElementBounds?.(targetId) ??
            renderer?.getLayoutBounds?.(targetId) ??
            null)
          : null;
      const containerBounds =
        containerId !== undefined ? (renderer?.getElementBounds?.(containerId) ?? null) : null;

      if (!targetBounds || !containerBounds) {
        const fallbackMoved = invokeNativeScrollIntoView(target);
        if (allowRetry && targetId !== undefined && containerId !== undefined) {
          cancelRetry();
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            tryScrollElementIntoView(target, opts, false);
          }, 32);
        }
        return fallbackMoved;
      }

      const state = controller.getState();
      if (axis === 'x') {
        const currentLeft = Math.max(0, -(state?.offsetX ?? 0));
        const viewWidth = containerBounds.width || (state?.viewportWidth ?? 0);
        const left = targetBounds.x - containerBounds.x + currentLeft;
        const right = left + targetBounds.width;
        if (left < currentLeft || right > currentLeft + viewWidth) {
          const nextLeft =
            align === 'center'
              ? Math.max(0, left - (viewWidth - targetBounds.width) / 2)
              : left < currentLeft
                ? Math.max(0, left)
                : Math.max(0, right - viewWidth);
          scrollTo({ left: nextLeft, behavior });
          return true;
        }
        return false;
      }

      const currentTop = Math.max(0, -(state?.offsetY ?? 0));
      const viewHeight = containerBounds.height || (state?.viewportHeight ?? 0);
      const top = targetBounds.y - containerBounds.y + currentTop;
      const bottom = top + targetBounds.height;
      if (top < currentTop || bottom > currentTop + viewHeight) {
        const nextTop =
          align === 'center'
            ? Math.max(0, top - (viewHeight - targetBounds.height) / 2)
            : top < currentTop
              ? Math.max(0, top)
              : Math.max(0, bottom - viewHeight);
        scrollTo({ top: nextTop, behavior });
        return true;
      }
      return false;
    };

    return {
      scrollTo,
      get scrollLeft() {
        const state = controller.getState();
        return state ? Math.max(0, -(state.offsetX ?? 0)) : readFallbackOffsets().x;
      },
      get scrollTop() {
        const state = controller.getState();
        return state ? Math.max(0, -(state.offsetY ?? 0)) : readFallbackOffsets().y;
      },
      get clientWidth() {
        const state = controller.getState();
        if (state) return state.viewportWidth ?? 0;
        const id = divRef.current?.id;
        return id !== undefined ? (renderer?.getElementBounds?.(id)?.width ?? 0) : 0;
      },
      get clientHeight() {
        const state = controller.getState();
        if (state) return state.viewportHeight ?? 0;
        const id = divRef.current?.id;
        return id !== undefined ? (renderer?.getElementBounds?.(id)?.height ?? 0) : 0;
      },
      get scrollWidth() {
        return controller.getState()?.contentWidth ?? 0;
      },
      get scrollHeight() {
        return controller.getState()?.contentHeight ?? 0;
      },
      observeContent(listener) {
        contentListeners.add(listener);
        return () => void contentListeners.delete(listener);
      },
      scrollElementIntoView(target, opts = {}) {
        cancelRetry();
        return tryScrollElementIntoView(target, opts, true);
      },
    };
  }, [controller, renderer, contentListeners]);

  useEffect(() => {
    assignRef(scrollRef, handle);
    return () => assignRef(scrollRef, null);
  }, [scrollRef, handle]);

  return (
    <div
      ref={divRef}
      testId={id}
      role={role}
      aria-label={ariaLabel}
      onScrollChange={(event: EventPayload) => {
        if (typeof event.scrollX === 'number' || typeof event.scrollY === 'number') {
          lastOffsetRef.current = {
            x: Math.max(0, -(event.scrollX ?? 0)),
            y: Math.max(0, -(event.scrollY ?? 0)),
          };
        }
        emitKgxScroll();
        onScroll?.();
      }}
      onContentSize={() => {
        for (const listener of contentListeners) listener();
      }}
      style={buildKgxScrollViewStyle(props, context, controller.scrollId)}
    >
      {textScope(props.style, children, context)}
    </div>
  );
}
