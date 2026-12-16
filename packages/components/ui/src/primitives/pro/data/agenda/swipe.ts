/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import { createSpring, type Spring } from '../../../kit/spring.js';
import type { CalendarDate } from '../../../date/model.js';

interface TrackEntry {
  readonly handle: HostMotionLayerHandle;
  readonly mode?: 'allday';
}

interface SwipeEngineState {
  pos: number;
  dayWidth: number;
  buffer: number;
  startStr: string | null;
  requested: { readonly day: string; readonly at: number } | null;
  axis: 'x' | 'y' | null;
  lastWheel: number;
  settleTimer: ReturnType<typeof setTimeout> | undefined;
  spring: Spring | null;
  touch: {
    readonly id: number;
    x: number;
    y: number;
    axis: 'x' | 'y' | null;
    time: number;
    velocity: number;
    dayWidth: number;
  } | null;
}

export interface AgendaSwipeController {
  readonly registerTrack: (handle: HostMotionLayerHandle | null, mode?: 'allday') => () => void;
  readonly attachWheelElement: (node: unknown) => void;
  readonly onPointerDownEvent: (ev: HostSurfacePointerEvent) => void;
  readonly onPointerMoveEvent: (ev: HostSurfacePointerEvent) => void;
  readonly onPointerUpEvent: (ev: HostSurfacePointerEvent) => void;
  readonly onPointerCancel: () => void;
}

export function useAgendaSwipeTrack(options: {
  readonly enabled: boolean;
  readonly buffer: number;
  readonly dayWidthPx: number;
  readonly startDate: CalendarDate | undefined;
  readonly isRtl: boolean;
  readonly reducedMotion: boolean;
  readonly isBusy: () => boolean;
  readonly onMove?: (nextStart: CalendarDate) => void;
}): AgendaSwipeController {
  const { enabled, buffer, dayWidthPx, startDate, isRtl, reducedMotion, isBusy, onMove } = options;
  const startStr = startDate?.toString() ?? null;
  const tracksRef = React.useRef<Set<TrackEntry>>(new Set());
  const stateRef = React.useRef<SwipeEngineState>({
    pos: 0,
    dayWidth: dayWidthPx,
    buffer,
    startStr: null,
    requested: null,
    axis: null,
    lastWheel: -Infinity,
    settleTimer: undefined,
    spring: null,
    touch: null,
  });

  const onMoveRef = React.useRef(onMove);
  onMoveRef.current = onMove;
  const startDateRef = React.useRef(startDate);
  startDateRef.current = startDate;
  const isBusyRef = React.useRef(isBusy);
  isBusyRef.current = isBusy;
  const reducedRef = React.useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  const paintTracks = React.useCallback(() => {
    const st = stateRef.current;
    const tx =
      st.buffer > 0 && st.dayWidth > 0 ? (isRtl ? 1 : -1) * (st.buffer + st.pos) * st.dayWidth : 0;
    for (const entry of tracksRef.current) {
      entry.handle.set({ left: tx });
    }
  }, [isRtl]);

  stateRef.current.dayWidth = dayWidthPx;
  stateRef.current.buffer = buffer;

  React.useEffect(() => {
    const st = stateRef.current;
    const spring = createSpring(
      0,
      340,
      36,
      (value) => {
        st.pos = value;
        paintTracks();
      },
      () => reducedRef.current,
    );
    st.spring = spring;
    return () => {
      spring.stop();
      st.spring = null;
      if (st.settleTimer !== undefined) clearTimeout(st.settleTimer);
    };
  }, [paintTracks]);

  React.useLayoutEffect(() => {
    const st = stateRef.current;
    if (startDate && st.buffer > 0 && st.startStr && startStr && startStr !== st.startStr) {
      const prevParts = st.startStr.split('-').map(Number);
      if (prevParts.length === 3) {
        const prevMs = Date.UTC(prevParts[0]!, prevParts[1]! - 1, prevParts[2]!);
        const nextMs = Date.UTC(startDate.year, startDate.month - 1, startDate.day);
        const diffDays = Math.round((nextMs - prevMs) / 86_400_000);
        if (diffDays !== 0) {
          st.pos -= diffDays;
          if (st.requested?.day === startStr) {
            st.pos = Math.max(-st.buffer, Math.min(st.buffer, st.pos));
            st.spring?.tune(300, 32);
            st.spring?.set(st.pos, true);
          } else if (Math.abs(diffDays) <= st.buffer && !reducedRef.current) {
            clearTimeout(st.settleTimer);
            st.settleTimer = undefined;
            st.axis = null;
            st.requested = null;
            st.pos = Math.max(-st.buffer, Math.min(st.buffer, st.pos));
            st.spring?.tune(185, 25);
            st.spring?.set(st.pos, true);
            st.spring?.set(0, false);
          } else {
            clearTimeout(st.settleTimer);
            st.settleTimer = undefined;
            st.axis = null;
            st.requested = null;
            st.pos = 0;
            st.spring?.set(0, true);
          }
        }
      }
    } else if (!st.buffer) {
      st.pos = 0;
      st.spring?.set(0, true);
    }
    if (st.requested?.day === startStr) st.requested = null;
    st.startStr = startStr;
    paintTracks();
  }, [buffer, dayWidthPx, paintTracks, startDate, startStr]);

  const requestDayShift = React.useCallback((deltaDays: number) => {
    const cur = startDateRef.current;
    if (!cur || deltaDays === 0) return;
    const next = cur.add({ days: deltaDays });
    stateRef.current.requested = { day: next.toString(), at: performance.now() };
    React.startTransition(() => {
      onMoveRef.current?.(next);
    });
  }, []);

  const applyDelta = React.useCallback(
    (deltaDaysFloat: number) => {
      const st = stateRef.current;
      if (st.buffer <= 0) return;
      st.spring?.stop();
      st.pos = Math.max(-st.buffer, Math.min(st.buffer, st.pos + deltaDaysFloat));
      paintTracks();
      const rounded = Math.round(st.pos);
      if (
        Math.abs(rounded) >= Math.ceil(st.buffer / 2) &&
        !(st.requested !== null && performance.now() - st.requested.at < 1000)
      ) {
        requestDayShift(rounded);
      }
    },
    [paintTracks, requestDayShift],
  );

  const settleTo = React.useCallback(
    (targetDays: number) => {
      const st = stateRef.current;
      const clamped = Math.max(-st.buffer, Math.min(st.buffer, targetDays));
      if (clamped !== 0) {
        requestDayShift(clamped);
      } else {
        st.spring?.tune(340, 36);
        st.spring?.set(st.pos, true);
        st.spring?.set(0, reducedRef.current);
      }
    },
    [requestDayShift],
  );

  const registerTrack = React.useCallback(
    (handle: HostMotionLayerHandle | null, mode?: 'allday') => {
      if (!handle) return () => undefined;
      const entry: TrackEntry = { handle, mode };
      tracksRef.current.add(entry);
      paintTracks();
      return () => {
        tracksRef.current.delete(entry);
      };
    },
    [paintTracks],
  );

  const wheelCleanupRef = React.useRef<(() => void) | null>(null);
  const attachWheelElement = React.useCallback(
    (node: unknown) => {
      wheelCleanupRef.current?.();
      wheelCleanupRef.current = null;
      if (!enabled || buffer <= 0 || typeof Element === 'undefined' || !(node instanceof Element)) {
        return;
      }
      const onWheel = (raw: Event) => {
        const ev = raw as WheelEvent;
        if (ev.ctrlKey || ev.defaultPrevented) return;
        const mult = ev.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
        const dx = ev.deltaX * mult;
        const dy = ev.deltaY * mult;
        const st = stateRef.current;
        if (ev.timeStamp - st.lastWheel > 120) st.axis = null;
        st.lastWheel = ev.timeStamp;
        if (!st.axis) {
          if (dx === 0 && dy === 0) return;
          if (Math.abs(dx) >= 6 && Math.abs(dx) > Math.abs(dy) * 1.5) {
            st.axis = 'x';
          } else {
            st.axis = 'y';
          }
        }
        if (st.axis !== 'x') return;
        ev.preventDefault();
        if (isBusyRef.current() || st.dayWidth <= 0) return;
        clearTimeout(st.settleTimer);
        st.settleTimer = setTimeout(() => {
          st.settleTimer = undefined;
          st.axis = null;
          settleTo(Math.round(st.pos));
        }, 120);
        applyDelta((isRtl ? -dx : dx) / st.dayWidth);
      };
      node.addEventListener('wheel', onWheel, { passive: false });
      wheelCleanupRef.current = () => node.removeEventListener('wheel', onWheel);
    },
    [applyDelta, buffer, enabled, isRtl, settleTo],
  );

  React.useEffect(() => () => wheelCleanupRef.current?.(), []);

  const onPointerDownEvent = React.useCallback(
    (ev: HostSurfacePointerEvent) => {
      const st = stateRef.current;
      if (!enabled || buffer <= 0 || ev.pointerType !== 'touch' || isBusyRef.current()) return;
      st.touch = {
        id: ev.pointerId,
        x: ev.clientX,
        y: ev.clientY,
        axis: null,
        time: performance.now(),
        velocity: 0,
        dayWidth: st.dayWidth,
      };
    },
    [buffer, enabled],
  );

  const onPointerMoveEvent = React.useCallback(
    (ev: HostSurfacePointerEvent) => {
      const st = stateRef.current;
      const touch = st.touch;
      if (!touch || ev.pointerId !== touch.id) return;
      const now = performance.now();
      if (!touch.axis) {
        const dx = ev.clientX - touch.x;
        const dy = ev.clientY - touch.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
        touch.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        touch.dayWidth = st.dayWidth;
        if (touch.axis !== 'x' || touch.dayWidth <= 0 || isBusyRef.current()) {
          st.touch = null;
          return;
        }
        clearTimeout(st.settleTimer);
        st.settleTimer = undefined;
        touch.velocity = ((isRtl ? 1 : -1) * dx) / touch.dayWidth / Math.max(1, now - touch.time);
        touch.x = ev.clientX;
        touch.time = now;
        return;
      }
      const deltaDays = ((isRtl ? 1 : -1) * (ev.clientX - touch.x)) / touch.dayWidth;
      const dt = now - touch.time;
      if (dt > 0) touch.velocity = (deltaDays / dt) * 0.8 + 0.2 * touch.velocity;
      touch.x = ev.clientX;
      touch.time = now;
      applyDelta(deltaDays);
    },
    [applyDelta, isRtl],
  );

  const finishTouch = React.useCallback(
    (ev?: HostSurfacePointerEvent) => {
      const st = stateRef.current;
      const touch = st.touch;
      if (!touch || (ev && ev.pointerId !== touch.id)) return;
      st.touch = null;
      if (touch.axis !== 'x') return;
      const dt = performance.now() - touch.time;
      const v = ev && dt < 80 ? touch.velocity : 0;
      let target = Math.round(st.pos + 150 * v);
      if (Math.abs(v) * touch.dayWidth >= 0.3) {
        target =
          v > 0
            ? Math.max(target, Math.floor(st.pos) + 1)
            : Math.min(target, Math.ceil(st.pos) - 1);
      }
      settleTo(target);
    },
    [settleTo],
  );

  return React.useMemo(
    () => ({
      registerTrack,
      attachWheelElement,
      onPointerDownEvent,
      onPointerMoveEvent,
      onPointerUpEvent: finishTouch,
      onPointerCancel: () => finishTouch(),
    }),
    [attachWheelElement, finishTouch, onPointerDownEvent, onPointerMoveEvent, registerTrack],
  );
}
