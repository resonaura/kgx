/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfaceWheelEvent } from '@kgx/host';
import { pageAfter } from './grid.js';

/** Live multi-finger swipe callbacks bridged from the compositor's gesture router. */
export interface LaunchpadSwipeHandler {
  readonly pan: (dx: number) => void;
  readonly finish: (cancelled: boolean) => void;
}

/** Smooth elastic resistance when pulling past the first or last Launchpad page. */
export function rubberBandPage(page: number, pages: number, moved: number, width: number): number {
  const span = Math.max(1, width);
  const raw = page - moved / span;
  const max = Math.max(0, pages - 1);
  if (raw < 0) return raw * 0.28;
  if (raw > max) return max + (raw - max) * 0.28;
  return raw;
}

/** Chooses the destination page after a trackpad/touchpad swipe (gentler than pointer drag). */
function pageAfterGesture(
  page: number,
  pages: number,
  moved: number,
  width: number,
  speed: number,
): number {
  const way = -moved / Math.max(1, width);
  const thrown = Math.abs(speed) > 320 && Math.sign(-speed) === Math.sign(way);
  if (Math.abs(way) > 0.22 || thrown) {
    return Math.max(0, Math.min(pages - 1, page + Math.sign(way)));
  }
  return pageAfter(page, pages, moved, width, speed);
}

/**
 * Continuous 2-finger trackpad paging, mouse-wheel paging, pinch-to-zoom forwarding, and
 * 3/4-finger compositor swipe handling for Launchpad.
 */
export function useLaunchpadPaging(options: {
  readonly page: number;
  readonly pageCount: number;
  readonly width: number;
  readonly disabled: boolean;
  readonly strip: {
    readonly pullValue: (value: number) => void;
    readonly settle: (to: number) => void;
  };
  readonly onPage: (page: number) => void;
  readonly onZoom?: ((deltaY: number) => boolean) | undefined;
  readonly bindSwipe?: ((handler: LaunchpadSwipeHandler) => () => void) | undefined;
}): (event: HostSurfaceWheelEvent) => void {
  const live = React.useRef(options);
  live.current = options;

  // Continuous horizontal trackpad scroll state.
  const wheelPan = React.useRef<{
    active: boolean;
    startPage: number;
    moved: number;
    speed: number;
    lastAt: number;
    timer?: ReturnType<typeof setTimeout>;
    tailUntil: number;
    tailSign: number;
  }>({ active: false, startPage: 0, moved: 0, speed: 0, lastAt: 0, tailUntil: 0, tailSign: 0 });

  // Vertical mouse-wheel stepped paging state.
  const stepPush = React.useRef({ way: 0, until: 0 });

  // 3/4-finger compositor swipe state.
  const swipePan = React.useRef({ active: false, startPage: 0, moved: 0, speed: 0, lastAt: 0 });

  const settleWheelPan = React.useCallback(() => {
    const pan = wheelPan.current;
    clearTimeout(pan.timer);
    pan.timer = undefined;
    if (!pan.active) return;
    pan.active = false;
    const { pageCount, width, strip, onPage } = live.current;
    const to = pageAfterGesture(pan.startPage, pageCount, pan.moved, width, pan.speed);
    strip.settle(to);
    if (to !== pan.startPage) {
      pan.tailUntil = performance.now() + 260;
      pan.tailSign = Math.sign(pan.moved);
      onPage(to);
    }
  }, []);

  React.useEffect(() => {
    const pan = wheelPan.current;
    return () => {
      clearTimeout(pan.timer);
      pan.timer = undefined;
    };
  }, []);

  React.useEffect(() => {
    const { bindSwipe } = live.current;
    if (!bindSwipe) return undefined;
    return bindSwipe({
      pan: (dx: number) => {
        const { page, pageCount, width, disabled, strip } = live.current;
        if (disabled || pageCount < 2) return;
        const state = swipePan.current;
        const now = performance.now();
        if (!state.active) {
          state.active = true;
          state.startPage = page;
          state.moved = 0;
          state.speed = 0;
          state.lastAt = now;
        }
        const dt = Math.max(1, now - state.lastAt);
        state.speed = state.speed * 0.55 + (dx / dt) * 1000 * 0.45;
        state.moved += dx;
        state.lastAt = now;
        strip.pullValue(rubberBandPage(state.startPage, pageCount, state.moved, width));
      },
      finish: (cancelled: boolean) => {
        const state = swipePan.current;
        if (!state.active) return;
        state.active = false;
        const { pageCount, width, strip, onPage } = live.current;
        const to = cancelled
          ? state.startPage
          : pageAfterGesture(state.startPage, pageCount, state.moved, width, state.speed);
        strip.settle(to);
        if (to !== state.startPage) onPage(to);
      },
    });
  }, [options.bindSwipe]);

  return React.useCallback(
    (event: HostSurfaceWheelEvent) => {
      const { page, pageCount, width, disabled, strip, onPage, onZoom } = live.current;
      if (event.zooms) {
        if (onZoom?.(event.deltaY)) event.preventDefault();
        return;
      }
      if (disabled || pageCount < 2) return;

      const absX = Math.abs(event.deltaX);
      const absY = Math.abs(event.deltaY);
      const now = performance.now();

      if (absX >= absY && absX > 0) {
        event.preventDefault();
        const pan = wheelPan.current;
        const dx = -event.deltaX;
        // Suppress momentum inertia tail in the same direction right after turning a page.
        if (!pan.active && now < pan.tailUntil && Math.sign(dx) === pan.tailSign) {
          pan.tailUntil = Math.max(pan.tailUntil, now + 90);
          return;
        }
        if (!pan.active) {
          pan.active = true;
          pan.startPage = page;
          pan.moved = 0;
          pan.speed = 0;
          pan.lastAt = now;
        }
        const dt = Math.max(1, now - pan.lastAt);
        pan.speed = pan.speed * 0.55 + (dx / dt) * 1000 * 0.45;
        pan.moved += dx;
        pan.lastAt = now;
        strip.pullValue(rubberBandPage(pan.startPage, pageCount, pan.moved, width));
        clearTimeout(pan.timer);
        pan.timer = setTimeout(settleWheelPan, 100);
        return;
      }

      if (absY === 0) return;
      const state = stepPush.current;
      if (now < state.until) {
        state.until = Math.max(state.until, now + 90);
        return;
      }
      state.way += event.deltaY;
      if (Math.abs(state.way) < 40) return;
      const way = state.way > 0 ? 1 : -1;
      stepPush.current = { way: 0, until: now + 320 };
      const next = Math.max(0, Math.min(pageCount - 1, page + way));
      if (next !== page) onPage(next);
    },
    [settleWheelPan],
  );
}
