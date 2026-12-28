/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import {
  isLayer,
  PointerPresses,
  type HostBoxProps,
  type HostCanvasProps,
  type HostSurfacePointerEvent,
} from '@kgx/host';

export interface RawPointerEventLike {
  readonly target?: EventTarget | null;
  readonly pointerId: number;
  readonly pointerType: string;
  readonly button: number;
  readonly buttons: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly currentTarget: Element;
  preventDefault?(): void;
  stopPropagation?(): void;
}

const INTERACTIVE_CONTROL_SELECTOR =
  'button, input, select, textarea, a[href], [role="button"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="combobox"], [role="listbox"], [role="option"], [role="tab"], [contenteditable="true"]';

export function wrapSurfacePointerEvent(
  event: RawPointerEventLike,
  claim?: () => boolean,
): HostSurfacePointerEvent {
  const surface = event.currentTarget;
  const interactive =
    typeof Element !== 'undefined' && event.target instanceof Element
      ? event.target.closest('button, input, select, textarea, a[href]')
      : null;
  const control =
    typeof Element !== 'undefined' && event.target instanceof Element
      ? event.target.closest(INTERACTIVE_CONTROL_SELECTOR)
      : null;
  const fromControl = control !== null && control !== surface && surface.contains(control);
  // A motion wrapper must not steal a button's click target (including submit/reset defaults).
  const target = interactive && surface.contains(interactive) ? interactive : surface;
  const pointerId = event.pointerId;
  // Moving a captured window uses only client coordinates. Reading its bounds after a
  // transform would force layout. Consumers needing local coordinates share one measurement.
  let bounds: HostSurfacePointerEvent['rect'] | undefined;
  return {
    pointerId,
    pointerType: event.pointerType,
    button: event.button,
    buttons: event.buttons,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    clientX: event.clientX,
    clientY: event.clientY,
    fromControl,
    get rect() {
      if (!bounds) {
        const { left, top, width, height } = surface.getBoundingClientRect();
        bounds = { left, top, width, height };
      }
      return bounds;
    },
    setPointerCapture: (options) => {
      if (claim && !options?.shared && !claim()) return;
      try {
        target.setPointerCapture?.(pointerId);
      } catch {
        // Synthetic or detached pointers may not be active in the browser pointer table.
      }
    },
    hasPointerCapture: () => Boolean(target.hasPointerCapture?.(pointerId)),
    releasePointerCapture: () => {
      try {
        target.releasePointerCapture?.(pointerId);
      } catch {
        // Ignore when pointer capture was already released by pointerup.
      }
    },
    preventDefault: () => event.preventDefault?.(),
    stopPropagation: () => event.stopPropagation?.(),
  };
}

/** What follows a pressed pointer itself: text is selected in it, or its thumb moves. */
const FIELD_SELECTOR =
  'textarea, select, [contenteditable="true"], input:not([type="button"], [type="checkbox"], [type="radio"], [type="submit"])';

const presses = new PointerPresses();

/** React tells a box of the events in a portal opened from it, which is not in it on the page. */
const isInside = (surface: Element, target: EventTarget | null): boolean =>
  typeof Node === 'undefined' || !(target instanceof Node) || surface.contains(target);

const isInField = (surface: Element, target: EventTarget | null): boolean => {
  const field =
    typeof Element !== 'undefined' && target instanceof Element
      ? target.closest(FIELD_SELECTOR)
      : null;
  return field !== null && field !== surface && surface.contains(field);
};

type PointerProps = Pick<
  HostBoxProps,
  | 'ariaModal'
  | 'layerFrame'
  | 'onBackdropPress'
  | 'onPointerCancel'
  | 'onPointerDown'
  | 'onPointerDownEvent'
  | 'onPointerMoveEvent'
  | 'onPointerUpEvent'
  | 'role'
>;

/** Tells the box of a press, and of the moves of the pointer until it is up or taken by another. */
function follow(props: PointerProps, event: React.PointerEvent<HTMLElement>): void {
  const surface = event.currentTarget;
  const { pointerId } = event;
  const { onPointerMoveEvent, onPointerUpEvent, onPointerCancel } = props;
  const detach = (): void => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
  };
  const cancel = (): void => {
    detach();
    onPointerCancel?.();
  };
  const held = { cancel };
  const claim = (): boolean => presses.claim(pointerId, held);
  const wrapped = (raw: PointerEvent): HostSurfacePointerEvent =>
    wrapSurfacePointerEvent(
      {
        pointerId: raw.pointerId,
        pointerType: raw.pointerType,
        button: raw.button,
        buttons: raw.buttons,
        clientX: raw.clientX,
        clientY: raw.clientY,
        altKey: raw.altKey,
        shiftKey: raw.shiftKey,
        ctrlKey: raw.ctrlKey,
        metaKey: raw.metaKey,
        currentTarget: surface,
      },
      claim,
    );
  const onMove = (raw: PointerEvent): void => {
    if (raw.pointerId === pointerId) onPointerMoveEvent?.(wrapped(raw));
  };
  const onUp = (raw: PointerEvent): void => {
    if (raw.pointerId !== pointerId) return;
    detach();
    onPointerUpEvent?.(wrapped(raw));
  };
  const onCancel = (raw: PointerEvent): void => {
    if (raw.pointerId === pointerId) cancel();
  };
  if (props.onPointerDownEvent && (onPointerMoveEvent || onPointerUpEvent || onPointerCancel)) {
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onCancel, { passive: true });
  }
  presses.hear(pointerId, held, {
    event: event.nativeEvent,
    inField: isInField(surface, event.target),
    frame: props.layerFrame,
    layer: isLayer(props),
    run: () => {
      props.onPointerDown?.();
      props.onPointerDownEvent?.(wrapSurfacePointerEvent(event, claim));
    },
  });
}

export const pointerHandlers = (props: PointerProps) => ({
  onPointerDown:
    props.onPointerDownEvent || props.onPointerDown || isLayer(props)
      ? (event: React.PointerEvent<HTMLElement>) => {
          const surface = event.currentTarget;
          if (!isInside(surface, event.target)) return;
          if (props.onBackdropPress) surface.dataset.kgxBd = event.target === surface ? '1' : '0';
          follow(props, event);
        }
      : undefined,
  // Between a press and its end the listeners of the window above report the moves.
  onPointerMove: props.onPointerMoveEvent
    ? (event: React.PointerEvent<HTMLElement>) => {
        if (event.buttons !== 0 || event.pointerType === 'touch') return;
        if (isInside(event.currentTarget, event.target))
          props.onPointerMoveEvent?.(wrapSurfacePointerEvent(event));
      }
    : undefined,
});

/** What is drawn on a canvas under a pressed pointer is not a drag of the box around it. */
export function hearCanvasPress(
  props: Pick<HostCanvasProps, 'onPointerDownEvent' | 'onPointerMoveEvent' | 'onPointerCancel'>,
  event: React.PointerEvent<HTMLCanvasElement>,
): void {
  if (!props.onPointerDownEvent) return;
  const held = { cancel: () => props.onPointerCancel?.() };
  presses.hear(event.pointerId, held, {
    event: event.nativeEvent,
    run: () =>
      props.onPointerDownEvent?.(
        wrapSurfacePointerEvent(event, () => presses.claim(event.pointerId, held)),
      ),
  });
}
