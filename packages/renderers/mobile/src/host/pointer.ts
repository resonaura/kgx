/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useContext, useRef } from 'react';
import type {
  GestureResponderEvent,
  HostInstance,
  LayoutChangeEvent,
  ViewProps,
} from 'react-native';
import type { HostBoxProps, HostSurfacePointerEvent } from '@kgx/host';
import { ScrollSurfaceContext } from './layout/sticky.js';

interface Finger {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

/** The fields of a touch that a phone and a browser both have. */
interface TouchPoint {
  readonly identifier: number | string;
  readonly pageX: number;
  readonly pageY: number;
}

/** The finger `id` of an event, or the first one that it is about. */
function fingerOf(event: GestureResponderEvent, id?: number): Finger | undefined {
  const changed: ArrayLike<TouchPoint> = event.nativeEvent.changedTouches ?? [];
  for (const touch of Array.from(changed)) {
    const identifier = Number(touch.identifier) || 0;
    if (id === undefined || identifier === id)
      return { id: identifier, x: touch.pageX, y: touch.pageY };
  }
  return undefined;
}

/**
 * A surface that follows a finger, such as the track of a switch or a row of tabs. It hears the
 * finger from the moment it comes down, also on a button inside, as pointer events in a browser
 * do. The button keeps the press until the finger moves away with the surface.
 */
export function useSurfacePointer(props: HostBoxProps): {
  readonly attach: (node: HostInstance | null) => void;
  readonly handlers: ViewProps;
  /** It takes the finger, so nothing around or inside it can be scrolled or pressed by it. */
  readonly follows: boolean;
  readonly onLayout: ViewProps['onLayout'];
} {
  const element = useRef<HostInstance | null>(null);
  const size = useRef({ width: 0, height: 0 });
  const rect = useRef({ left: 0, top: 0, width: 0, height: 0 });
  const finger = useRef<Finger | undefined>(undefined);
  const captured = useRef(false);
  const surface = useContext(ScrollSurfaceContext);
  const attach = (node: HostInstance | null) => {
    element.current = node;
  };
  const follows = Boolean(
    props.onPointerDownEvent ||
    props.onPointerMoveEvent ||
    props.onPointerUpEvent ||
    props.onPointerCancel,
  );
  const { onLayout } = props;
  const measure =
    follows || onLayout
      ? (event: LayoutChangeEvent) => {
          const { width, height } = event.nativeEvent.layout;
          size.current = { width, height };
          onLayout?.({ width, height });
        }
      : undefined;
  // One that only wants to know leaves the finger to whatever it is on.
  if (!follows) {
    const { onPointerDown } = props;
    const handlers = onPointerDown ? { onTouchStart: () => onPointerDown() } : {};
    return { attach, handlers, follows, onLayout: measure };
  }

  // A row of choices that scrolls sideways gives the drag to the scroller and keeps the tap.
  const yields = () => surface?.horizontal === true && surface.canPan();
  const belongs = (event: GestureResponderEvent): boolean => {
    if (yields()) return false;
    const from = finger.current;
    if (!from || surface?.horizontal !== false || !surface.canPan()) return true;
    // On a page that scrolls, a drag up or down belongs to the page.
    const { pageX, pageY } = event.nativeEvent;
    return Math.abs(pageX - from.x) > Math.abs(pageY - from.y);
  };
  const toEvent = ({ id, x, y }: Finger): HostSurfacePointerEvent => ({
    pointerId: id,
    pointerType: 'touch',
    button: 0,
    buttons: 1,
    clientX: x,
    clientY: y,
    rect: rect.current,
    setPointerCapture: () => {
      captured.current = true;
    },
    hasPointerCapture: () => captured.current,
    releasePointerCapture: () => {
      captured.current = false;
    },
  });
  const ends = (event: GestureResponderEvent): Finger | undefined => {
    const last = finger.current && fingerOf(event, finger.current.id);
    if (last) finger.current = undefined;
    return last;
  };
  return {
    attach,
    follows,
    onLayout: measure,
    handlers: {
      onStartShouldSetResponder: () => true,
      onMoveShouldSetResponder: belongs,
      onResponderTerminationRequest: yields,
      onTouchStart: (event) => {
        const down = finger.current ? undefined : fingerOf(event);
        if (!down) return;
        finger.current = down;
        // Where the surface is now, which stays right while the finger crosses its children.
        const place = element.current?.getBoundingClientRect();
        rect.current = { left: place?.left ?? 0, top: place?.top ?? 0, ...size.current };
        props.onPointerDown?.();
        props.onPointerDownEvent?.(toEvent(down));
      },
      onTouchMove: (event) => {
        const moved = finger.current && fingerOf(event, finger.current.id);
        if (moved) props.onPointerMoveEvent?.(toEvent(moved));
      },
      onTouchEnd: (event) => {
        const up = ends(event);
        if (up) props.onPointerUpEvent?.(toEvent(up));
        if (up) captured.current = false;
      },
      onTouchCancel: (event) => {
        if (!ends(event)) return;
        captured.current = false;
        props.onPointerCancel?.();
      },
    },
  };
}

interface OverEvent {
  readonly nativeEvent: { readonly pointerType: string };
}

/** Hears what rests over a view: a mouse, a pen or a gaze. A finger enters too, but only to press. */
export function whenOver(heard: (() => void) | undefined) {
  if (!heard) return undefined;
  return ({ nativeEvent }: OverEvent): void => {
    if (nativeEvent.pointerType !== 'touch') heard();
  };
}
