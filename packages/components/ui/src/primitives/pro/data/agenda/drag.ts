/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { HostMotionLayerHandle } from '@kgx/host';
import { createSpring, scheduleAfterSpringTick, type Spring } from '../../../kit/spring.js';
import { toCalendarDateTime } from './date.js';
import type { AgendaEvent, NormalizedAgendaEvent } from './types.js';

export function normalizeSingleEvent(
  rawEvent: NormalizedAgendaEvent | AgendaEvent,
  agEvents: readonly NormalizedAgendaEvent[] | undefined,
  timeZone: string,
): NormalizedAgendaEvent {
  const found = agEvents?.find((item) => item.id === rawEvent.id);
  if (found) return found;
  return {
    raw: rawEvent,
    id: rawEvent.id,
    title: rawEvent.title,
    start: toCalendarDateTime(rawEvent.start, timeZone),
    end: toCalendarDateTime(rawEvent.end, timeZone),
    isAllDay: Boolean('isAllDay' in rawEvent ? rawEvent.isAllDay : rawEvent.allDay),
    color: rawEvent.color,
    status: rawEvent.status ?? 'confirmed',
    isReadOnly: Boolean(rawEvent.isReadOnly),
    description: rawEvent.description,
  };
}

export function useFocusRegistry(
  key: string,
  register?: (key: string, fn: (() => void) | null) => void,
): React.MutableRefObject<unknown> {
  const ref = React.useRef<unknown>(null);

  React.useEffect(() => {
    if (!register) return undefined;
    register(key, () => {
      const node = ref.current as { focus?: (opts?: { preventScroll?: boolean }) => void } | null;
      node?.focus?.({ preventScroll: true });
    });
    return () => register(key, null);
  }, [key, register]);

  return ref;
}

export function useSpringMotionDrag(reducedMotion: boolean): {
  readonly motionRef: React.MutableRefObject<HostMotionLayerHandle | null>;
  readonly stopSprings: () => void;
  readonly snapToOrigin: () => void;
  readonly springBackFrom: (dx: number, dy: number) => void;
} {
  const motionRef = React.useRef<HostMotionLayerHandle | null>(null);
  const springXRef = React.useRef<Spring | null>(null);
  const springYRef = React.useRef<Spring | null>(null);

  React.useEffect(() => {
    const sx = createSpring(
      0,
      300,
      26,
      (v) => motionRef.current?.set({ x: v }),
      () => reducedMotion,
    );
    const sy = createSpring(
      0,
      300,
      26,
      (v) => motionRef.current?.set({ y: v }),
      () => reducedMotion,
    );
    springXRef.current = sx;
    springYRef.current = sy;
    return () => {
      sx.stop();
      sy.stop();
    };
  }, [reducedMotion]);

  const stopSprings = React.useCallback(() => {
    springXRef.current?.stop();
    springYRef.current?.stop();
  }, []);

  const snapToOrigin = React.useCallback(() => {
    springXRef.current?.stop();
    springYRef.current?.stop();
    motionRef.current?.set({ x: 0, y: 0 });
  }, []);

  const springBackFrom = React.useCallback((dx: number, dy: number) => {
    springXRef.current?.set(dx, true);
    springYRef.current?.set(dy, true);
    springXRef.current?.set(0, false);
    springYRef.current?.set(0, false);
  }, []);

  return { motionRef, stopSprings, snapToOrigin, springBackFrom };
}

export interface WindowSlideSpringOptions {
  readonly axis?: 'x' | 'y';
  readonly distancePx?: number;
  readonly fromOpacity?: number;
}

/**
 * Drives an imperative compositor-only spring transition (`transform` + `opacity`)
 * whenever `transitionKey` changes with a non-zero `direction`, avoiding React
 * tree remounts and extra re-renders during calendar period changes.
 */
export function useWindowSlideSpring(
  transitionKey: string,
  direction: -1 | 0 | 1,
  reducedMotion: boolean,
  options?: WindowSlideSpringOptions,
): React.MutableRefObject<HostMotionLayerHandle | null> {
  const motionRef = React.useRef<HostMotionLayerHandle | null>(null);
  const springPosRef = React.useRef<Spring | null>(null);
  const springOpacityRef = React.useRef<Spring | null>(null);
  const prevKeyRef = React.useRef(transitionKey);
  const directionRef = React.useRef(direction);
  directionRef.current = direction;
  const axis = options?.axis ?? 'x';
  const distancePx = options?.distancePx ?? 28;
  const fromOpacity = options?.fromOpacity ?? 0.35;

  React.useEffect(() => {
    const pos = createSpring(
      0,
      200,
      27,
      (v) => motionRef.current?.set(axis === 'y' ? { y: v } : { x: v }),
      () => reducedMotion,
    );
    const op = createSpring(
      1,
      200,
      27,
      (v) => motionRef.current?.set({ opacity: v }),
      () => reducedMotion,
    );
    springPosRef.current = pos;
    springOpacityRef.current = op;
    return () => {
      pos.stop();
      op.stop();
    };
  }, [axis, reducedMotion]);

  React.useLayoutEffect(() => {
    if (prevKeyRef.current === transitionKey) return;
    prevKeyRef.current = transitionKey;
    const dir = directionRef.current;
    if (dir === 0 || reducedMotion) {
      springPosRef.current?.set(0, true);
      springOpacityRef.current?.set(1, true);
      motionRef.current?.set(axis === 'y' ? { y: 0, opacity: 1 } : { x: 0, opacity: 1 });
      return;
    }
    const startOffset = dir * distancePx;
    motionRef.current?.set(
      axis === 'y'
        ? { y: startOffset, opacity: fromOpacity }
        : { x: startOffset, opacity: fromOpacity },
    );
    springPosRef.current?.set(startOffset, true);
    springPosRef.current?.set(0, false);
    springOpacityRef.current?.set(fromOpacity, true);
    springOpacityRef.current?.set(1, false);
  }, [axis, distancePx, fromOpacity, reducedMotion, transitionKey]);

  return motionRef;
}

export interface MonthPaneTransition<TSnapshot> {
  readonly exiting: { readonly snapshot: TSnapshot; readonly dir: -1 | 1 } | null;
  readonly enterRef: React.MutableRefObject<HostMotionLayerHandle | null>;
  readonly exitRef: React.MutableRefObject<HostMotionLayerHandle | null>;
  readonly viewportWidthRef: React.MutableRefObject<number>;
}

/**
 * Coordinates a full-width, synchronized two-pane carousel slide + cross-fade
 * when switching calendar months while keeping the live month grid cells mounted in place.
 */
export function useMonthDualPaneTransition<TSnapshot extends { readonly key: string }>(
  current: TSnapshot,
  direction: -1 | 0 | 1,
  reducedMotion: boolean,
): MonthPaneTransition<TSnapshot> {
  const enterRef = React.useRef<HostMotionLayerHandle | null>(null);
  const exitRef = React.useRef<HostMotionLayerHandle | null>(null);
  const viewportWidthRef = React.useRef<number>(0);
  const prevRef = React.useRef<TSnapshot>(current);
  const dirRef = React.useRef<-1 | 0 | 1>(direction);
  dirRef.current = direction;
  const activeDirRef = React.useRef<-1 | 0 | 1>(0);
  const springRef = React.useRef<Spring | null>(null);
  const [exiting, setExiting] = React.useState<{
    readonly snapshot: TSnapshot;
    readonly dir: -1 | 1;
  } | null>(null);

  React.useEffect(() => {
    const spring = createSpring(
      1,
      185,
      25,
      (p) => {
        const dir = activeDirRef.current;
        if (dir === 0) return;
        const w = viewportWidthRef.current > 0 ? viewportWidthRef.current : 480;
        enterRef.current?.set({
          x: dir * w * (1 - p),
          opacity: 0.35 + 0.65 * Math.min(1, p * 1.4),
        });
        exitRef.current?.set({
          x: -dir * w * p,
          opacity: Math.max(0, 1 - p * 1.15),
        });
        if (p >= 0.9999) {
          activeDirRef.current = 0;
          enterRef.current?.set({ x: 0, opacity: 1 });
          exitRef.current?.set({ x: -dir * w, opacity: 0 });
          scheduleAfterSpringTick(() => setExiting(null));
        }
      },
      () => reducedMotion,
    );
    springRef.current = spring;
    return () => {
      spring.stop();
      springRef.current = null;
    };
  }, [reducedMotion]);

  React.useLayoutEffect(() => {
    if (prevRef.current.key === current.key) {
      prevRef.current = current;
      return;
    }
    const prevSnapshot = prevRef.current;
    prevRef.current = current;
    const dir = dirRef.current;
    if (dir === 0 || reducedMotion) {
      springRef.current?.stop();
      activeDirRef.current = 0;
      enterRef.current?.set({ x: 0, opacity: 1 });
      setExiting(null);
      return;
    }
    const w = viewportWidthRef.current > 0 ? viewportWidthRef.current : 480;
    activeDirRef.current = dir;
    enterRef.current?.set({ x: dir * w, opacity: 0.35 });
    setExiting({ snapshot: prevSnapshot, dir });
  }, [current, reducedMotion]);

  React.useLayoutEffect(() => {
    if (!exiting) return;
    const w = viewportWidthRef.current > 0 ? viewportWidthRef.current : 480;
    activeDirRef.current = exiting.dir;
    enterRef.current?.set({ x: exiting.dir * w, opacity: 0.35 });
    exitRef.current?.set({ x: 0, opacity: 1 });
    springRef.current?.set(0, true);
    springRef.current?.set(1, false);
  }, [exiting]);

  return { exiting, enterRef, exitRef, viewportWidthRef };
}
