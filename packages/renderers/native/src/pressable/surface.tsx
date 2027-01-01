/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useRef, type ReactElement } from 'react';
import { useKazumiGX, type EventPayload, type InteractiveEvent } from '@kgx/react';
import {
  isLayer,
  PointerPresses,
  type HostBoxProps,
  type HostSurfacePinchEvent,
  type HostSurfacePointerEvent,
} from '@kgx/host';

/** The bit of `buttons` for each button of the engine: left, middle, right. */
const HELD = [1, 4, 2] as const;

/** The engine has one pointer. */
const POINTER = 1;

const windows = new WeakMap<object, PointerPresses>();

/** The presses of a window. The engine tells of a press from the innermost box outwards. */
function pressesOf(renderer: object | null | undefined): PointerPresses {
  const window = renderer ?? windows;
  const known = windows.get(window);
  if (known) return known;
  const made = new PointerPresses();
  windows.set(window, made);
  return made;
}

/** One event of the engine has the same id for all boxes that hear it. */
const pressId = (event: EventPayload): unknown =>
  'dispatchId' in event && event.dispatchId !== undefined ? event.dispatchId : event;

/** The last press that began on a button, in a field, and that is not to be heard outwards. */
const last: { control?: unknown; field?: unknown; stopped?: unknown } = {};

/** Tells the boxes around a button that a press began on it. */
export function tellControlPress(event: EventPayload): void {
  last.control = pressId(event);
}

/** The same for a field, which selects text or moves its thumb while the pointer is down. */
export function tellFieldPress(event: EventPayload): void {
  last.control = last.field = pressId(event);
}

/**
 * Native KazumiGX surface-pointer box. Registers `onMouseMove` whenever `onPointerMoveEvent`
 * is provided so the Rust engine attaches `capture_pointer()` on `mouseDown` frame 0 (allowing
 * drags to continue reliably even after leaving the element's bounds). Moves without a press come
 * with no button, as in the DOM, for surfaces that follow the pointer.
 */
export function KgxPointerBox({
  boxProps,
  divProps,
  renderElement,
}: {
  readonly boxProps: HostBoxProps;
  readonly divProps: Record<string, unknown>;
  readonly renderElement?: (props: Record<string, unknown>) => ReactElement;
}) {
  const { renderer } = useKazumiGX();
  const heldRef = useRef(false);
  const capturedRef = useRef(false);
  const propsRef = useRef(boxProps);
  propsRef.current = boxProps;
  const surface = useRef({
    cancel: () => {
      heldRef.current = false;
      capturedRef.current = false;
      propsRef.current.onPointerCancel?.();
    },
  }).current;

  const toSurfaceEvent = (event: EventPayload): HostSurfacePointerEvent => {
    const bounds = renderer?.getElementBounds?.(event.elementId);
    const id = pressId(event);
    return {
      pointerId: POINTER,
      pointerType: 'mouse',
      button: event.button ?? 0,
      buttons: heldRef.current ? (HELD[event.pressedButton ?? 0] ?? 0) : 0,
      altKey: event.modifiers?.alt ?? false,
      shiftKey: event.modifiers?.shift ?? false,
      ctrlKey: event.modifiers?.ctrl ?? false,
      metaKey: event.modifiers?.cmd ?? false,
      clientX: event.x ?? 0,
      clientY: event.y ?? 0,
      fromControl: last.control === id,
      rect: {
        left: bounds?.x ?? 0,
        top: bounds?.y ?? 0,
        width: bounds?.width ?? 0,
        height: bounds?.height ?? 0,
      },
      setPointerCapture: (options) => {
        if (!options?.shared && !pressesOf(renderer).claim(POINTER, surface)) return;
        heldRef.current = true;
        capturedRef.current = true;
      },
      hasPointerCapture: () => capturedRef.current,
      releasePointerCapture: () => {
        capturedRef.current = false;
      },
      stopPropagation: () => {
        last.stopped = id;
      },
    };
  };

  const toPinchEvent = (event: InteractiveEvent): HostSurfacePinchEvent => {
    const bounds = renderer?.getElementBounds?.(event.elementId);
    const phase: HostSurfacePinchEvent['phase'] =
      event.touchPhase === 'started'
        ? 'start'
        : event.touchPhase === 'ended'
          ? 'end'
          : event.touchPhase === 'cancelled'
            ? 'cancel'
            : 'move';
    return {
      delta: event.deltaY ?? 0,
      rotation: event.rotation ?? 0,
      phase,
      clientX: event.x ?? 0,
      clientY: event.y ?? 0,
      rect: {
        left: bounds?.x ?? 0,
        top: bounds?.y ?? 0,
        width: bounds?.width ?? 0,
        height: bounds?.height ?? 0,
      },
      altKey: event.modifiers?.alt ?? false,
      ctrlKey: event.modifiers?.ctrl ?? false,
      shiftKey: event.modifiers?.shift ?? false,
      metaKey: event.modifiers?.cmd ?? false,
      preventDefault: () => event.preventDefault?.(),
      stopPropagation: () => event.stopPropagation?.(),
    };
  };

  const mergedProps: Record<string, unknown> = {
    ...divProps,
    onMouseDown: (event: EventPayload) => {
      const primary = event.button === undefined || event.button === 0;
      const secondarySurface = event.button === 2 && propsRef.current.onPointerDownEvent !== undefined;
      if (!primary && !secondarySurface) return;
      const id = pressId(event);
      if (last.stopped === id) return;
      pressesOf(renderer).hear(POINTER, surface, {
        event: id,
        inField: last.field === id,
        frame: propsRef.current.layerFrame,
        layer: isLayer(propsRef.current),
        run: () => {
          heldRef.current = true;
          if (primary) propsRef.current.onPointerDown?.();
          propsRef.current.onPointerDownEvent?.(toSurfaceEvent(event));
        },
      });
    },
    onPinch: boxProps.onPinchEvent
      ? (event: InteractiveEvent) => {
          propsRef.current.onPinchEvent?.(toPinchEvent(event));
        }
      : undefined,
    onMouseMove: boxProps.onPointerMoveEvent
      ? (event: EventPayload) => {
          const pressed = event.pressedButton !== undefined && event.pressedButton !== null;
          if (pressed && pressesOf(renderer).lost(POINTER, surface)) return;
          propsRef.current.onPointerMoveEvent?.(toSurfaceEvent(event));
        }
      : undefined,
    onMouseUp: (event: EventPayload) => {
      if (!heldRef.current) return;
      heldRef.current = false;
      capturedRef.current = false;
      propsRef.current.onPointerUpEvent?.(toSurfaceEvent(event));
    },
    onMouseLeave: boxProps.onPointerLeave
      ? () => {
          propsRef.current.onPointerLeave?.();
        }
      : undefined,
  };
  return renderElement ? renderElement(mergedProps) : <div {...mergedProps} />;
}
