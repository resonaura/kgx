/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactElement } from 'react';
import type { HostBoxProps, HostSurfacePinchEvent } from '@kgx/host';
import { assignRef } from '@kgx/host';
import { DomMeasuredBox } from './dom-measure.js';

interface SafariGestureEvent extends Event {
  readonly scale: number;
  readonly rotation: number;
  readonly clientX?: number;
  readonly clientY?: number;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly shiftKey?: boolean;
  readonly metaKey?: boolean;
}

const isSafariGesture = (event: Event): event is SafariGestureEvent =>
  'scale' in event && typeof event.scale === 'number';

function rectOf(el: HTMLElement): HostSurfacePinchEvent['rect'] {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function twoFingerMetrics(touches: TouchList) {
  const a = touches[0];
  const b = touches[1];
  if (!a || !b) return null;
  const dx = b.clientX - a.clientX;
  const dy = b.clientY - a.clientY;
  return {
    distance: Math.max(1, Math.hypot(dx, dy)),
    angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}

/** Attaches non-passive wheel, Safari gesture, and 2-finger touch pinch/rotate listeners on DOM. */
export function DomWheelBox({
  props,
  render,
}: {
  readonly props: HostBoxProps;
  readonly render: (next: HostBoxProps) => ReactElement;
}): ReactElement {
  const nodeRef = useRef<HTMLElement | null>(null);
  const wheelRef = useRef(props.onWheelEvent);
  const pinchRef = useRef(props.onPinchEvent);
  useLayoutEffect(() => {
    wheelRef.current = props.onWheelEvent;
    pinchRef.current = props.onPinchEvent;
  });

  const attachRef = useCallback(
    (value: unknown) => {
      nodeRef.current = value instanceof HTMLElement ? value : null;
      assignRef(props.boxRef, value);
    },
    [props.boxRef],
  );

  useEffect(() => {
    const el = nodeRef.current;
    if (!el) return undefined;
    let safariScale = 1;
    let safariRotation = 0;
    let touchState: { distance: number; angleDeg: number } | null = null;
    let pointerPos = { x: 0, y: 0 };

    const onPointerMove = (event: PointerEvent) => {
      pointerPos = { x: event.clientX, y: event.clientY };
    };

    const onWheel = (event: WheelEvent) => {
      pointerPos = { x: event.clientX, y: event.clientY };
      // Browsers encode trackpad pinch-to-zoom as `wheel` with `ctrlKey: true`.
      if (event.ctrlKey && pinchRef.current) {
        pinchRef.current({
          delta: -event.deltaY * 0.01,
          rotation: 0,
          phase: 'move',
          clientX: event.clientX,
          clientY: event.clientY,
          rect: rectOf(el),
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          metaKey: event.metaKey,
          preventDefault: () => event.preventDefault(),
          stopPropagation: () => event.stopPropagation(),
        });
        return;
      }
      wheelRef.current?.({
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        zooms: event.ctrlKey || event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        clientX: event.clientX,
        clientY: event.clientY,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    const onGestureStart = (event: Event) => {
      if (!pinchRef.current || !isSafariGesture(event)) return;
      safariScale = event.scale || 1;
      safariRotation = event.rotation || 0;
      pinchRef.current({
        delta: 0,
        rotation: 0,
        phase: 'start',
        clientX: event.clientX ?? pointerPos.x,
        clientY: event.clientY ?? pointerPos.y,
        rect: rectOf(el),
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        metaKey: event.metaKey,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    const onGestureChange = (event: Event) => {
      if (!pinchRef.current || !isSafariGesture(event)) return;
      const nextScale = event.scale || 1;
      const nextRotation = event.rotation || 0;
      const delta = nextScale - safariScale;
      const rotation = nextRotation - safariRotation;
      safariScale = nextScale;
      safariRotation = nextRotation;
      pinchRef.current({
        delta,
        rotation,
        phase: 'move',
        clientX: event.clientX ?? pointerPos.x,
        clientY: event.clientY ?? pointerPos.y,
        rect: rectOf(el),
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        metaKey: event.metaKey,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    const onGestureEnd = (event: Event) => {
      if (!pinchRef.current || !isSafariGesture(event)) return;
      safariScale = 1;
      safariRotation = 0;
      pinchRef.current({
        delta: 0,
        rotation: 0,
        phase: 'end',
        clientX: event.clientX ?? pointerPos.x,
        clientY: event.clientY ?? pointerPos.y,
        rect: rectOf(el),
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        metaKey: event.metaKey,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    const onTouchStart = (event: TouchEvent) => {
      if (!pinchRef.current || event.touches.length !== 2) return;
      const m = twoFingerMetrics(event.touches);
      if (!m) return;
      touchState = { distance: m.distance, angleDeg: m.angleDeg };
      pinchRef.current({
        delta: 0,
        rotation: 0,
        phase: 'start',
        clientX: m.x,
        clientY: m.y,
        rect: rectOf(el),
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!pinchRef.current || !touchState || event.touches.length !== 2) return;
      const m = twoFingerMetrics(event.touches);
      if (!m) return;
      const delta = m.distance / touchState.distance - 1;
      let rotation = m.angleDeg - touchState.angleDeg;
      if (rotation > 180) rotation -= 360;
      if (rotation < -180) rotation += 360;
      touchState = { distance: m.distance, angleDeg: m.angleDeg };
      pinchRef.current({
        delta,
        rotation,
        phase: 'move',
        clientX: m.x,
        clientY: m.y,
        rect: rectOf(el),
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    const onTouchEnd = (event: TouchEvent) => {
      if (!pinchRef.current || !touchState || event.touches.length >= 2) return;
      touchState = null;
      pinchRef.current({
        delta: 0,
        rotation: 0,
        phase: event.type === 'touchcancel' ? 'cancel' : 'end',
        clientX: pointerPos.x,
        clientY: pointerPos.y,
        rect: rectOf(el),
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };

    el.addEventListener('pointermove', onPointerMove, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart, { passive: false });
    el.addEventListener('gesturechange', onGestureChange, { passive: false });
    el.addEventListener('gestureend', onGestureEnd, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
      el.removeEventListener('gestureend', onGestureEnd);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  const { onWheelEvent: _consumedWheel, onPinchEvent: _consumedPinch, ...rest } = props;
  return render({ ...rest, boxRef: attachRef });
}

/** Wraps `Box` with DOM wheel/pinch or layout observers before compiling styles. */
export function renderObservedDomBox(
  props: HostBoxProps,
  render: (next: HostBoxProps) => ReactElement,
): ReactElement | null {
  if (props.onWheelEvent || props.onPinchEvent) return <DomWheelBox props={props} render={render} />;
  if (props.onLayout || props.onBoundsChange) {
    return <DomMeasuredBox props={props} render={render} />;
  }
  return null;
}
