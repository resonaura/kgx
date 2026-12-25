/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  useKazumiGX,
  type EventPayload,
  type MotionBindDesc,
  type MotionBindProperty,
  type StyleDesc,
} from '@kgx/react';
import type { HostBoxProps, HostMotionLayerHandle, ImperativeLayerValues } from '@kgx/host';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { assignRef } from '@kgx/host';

type ChannelKey = keyof ImperativeLayerValues;

const CHANNEL_BIND_PROP: Readonly<Record<ChannelKey, MotionBindProperty>> = {
  left: 'left',
  top: 'top',
  x: 'translateX',
  y: 'translateY',
  width: 'width',
  height: 'height',
  opacity: 'opacity',
  scale: 'scale',
  scaleX: 'scaleX',
  scaleY: 'scaleY',
};

const CHANNEL_KEYS: readonly ChannelKey[] = [
  'left',
  'top',
  'x',
  'y',
  'width',
  'height',
  'opacity',
  'scale',
  'scaleX',
  'scaleY',
];

function applyStaticLayer(baseStyle: StyleDesc, cur: ImperativeLayerValues): StyleDesc {
  const hasTx = cur.x !== undefined && Math.abs(cur.x) > 1e-4;
  const hasTy = cur.y !== undefined && Math.abs(cur.y) > 1e-4;
  const hasS = cur.scale !== undefined && Math.abs(cur.scale - 1) > 1e-4;
  const hasSX = cur.scaleX !== undefined && Math.abs(cur.scaleX - 1) > 1e-4;
  const hasSY = cur.scaleY !== undefined && Math.abs(cur.scaleY - 1) > 1e-4;
  const needsTransform = Boolean(baseStyle.transform || hasTx || hasTy || hasS || hasSX || hasSY);
  return {
    ...baseStyle,
    ...(cur.left !== undefined ? { left: cur.left } : {}),
    ...(cur.top !== undefined ? { top: cur.top } : {}),
    ...(cur.width !== undefined ? { width: cur.width } : {}),
    ...(cur.height !== undefined ? { height: cur.height } : {}),
    ...(cur.opacity !== undefined ? { opacity: cur.opacity } : {}),
    ...(needsTransform
      ? {
          transform: {
            ...baseStyle.transform,
            ...(hasTx ? { translateX: cur.x } : {}),
            ...(hasTy ? { translateY: cur.y } : {}),
            ...(hasS ? { scale: cur.scale } : {}),
            ...(hasSX ? { scaleX: cur.scaleX } : {}),
            ...(hasSY ? { scaleY: cur.scaleY } : {}),
          },
        }
      : {}),
  };
}

/**
 * Native KazumiGX imperative compositor layer with zero mount-time MotionValue
 * allocations. Channels are registered on demand only when `.set()` is actually
 * invoked, and Rust unpins idle bindings automatically without React re-renders.
 */
export function KgxImperativeMotionBox({
  initial,
  motionLayerRef,
  divProps,
  baseStyle,
  renderElement,
}: {
  readonly initial: ImperativeLayerValues | undefined;
  readonly motionLayerRef: React.Ref<HostMotionLayerHandle>;
  readonly divProps: Record<string, unknown>;
  readonly baseStyle: StyleDesc;
  readonly renderElement?: (props: Record<string, unknown>) => React.ReactElement;
}) {
  const rawId = useId();
  const baseId = `kgx-ml-${rawId}`;
  const { renderer } = useKazumiGX();
  const rendererRef = useRef(renderer);
  rendererRef.current = renderer;

  const stateRef = useRef<ImperativeLayerValues>({ ...initial });
  const sentRef = useRef<Partial<Record<ChannelKey, number>>>({});
  const allocatedRef = useRef<Set<ChannelKey>>(new Set());
  const [boundMask, setBoundMask] = useState(0);
  const [, setFallbackRev] = useState(0);
  const boundMaskRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const allocated = allocatedRef.current;
    return () => {
      if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const r = rendererRef.current;
      if (!r?.configureMotionValue || allocated.size === 0) return;
      for (const ch of allocated) {
        r.configureMotionValue(`${baseId}:${ch}`, '{"kind":"remove"}');
      }
      allocated.clear();
    };
  }, [baseId]);

  const handle = useMemo<HostMotionLayerHandle>(
    () => ({
      set(next) {
        const merged: ImperativeLayerValues = { ...stateRef.current, ...next };
        stateRef.current = merged;
        const r = rendererRef.current;
        const setNativeMotion =
          typeof r?.setMotionValue === 'function' ? r.setMotionValue.bind(r) : null;

        if (!setNativeMotion) {
          let changed = false;
          for (let i = 0; i < CHANNEL_KEYS.length; i++) {
            const key = CHANNEL_KEYS[i]!;
            const nextVal = next[key];
            if (nextVal === undefined || !Number.isFinite(nextVal)) continue;
            const prevVal = sentRef.current[key];
            if (prevVal !== undefined && Math.abs(prevVal - nextVal) < 1e-4) continue;
            sentRef.current[key] = nextVal;
            changed = true;
          }
          if (!changed) return;
          if (typeof requestAnimationFrame === 'function') {
            if (rafRef.current === null) {
              rafRef.current = requestAnimationFrame(() => {
                rafRef.current = null;
                setFallbackRev((v) => v + 1);
              });
            }
          } else {
            setFallbackRev((v) => v + 1);
          }
          return;
        }

        let nextMask = boundMaskRef.current;

        for (let i = 0; i < CHANNEL_KEYS.length; i++) {
          const key = CHANNEL_KEYS[i]!;
          const nextVal = next[key];
          if (nextVal === undefined || !Number.isFinite(nextVal)) continue;
          const bit = 1 << i;
          if ((nextMask & bit) === 0) {
            nextMask |= bit;
          }
          const prevVal = sentRef.current[key];
          if (prevVal !== undefined && Math.abs(prevVal - nextVal) < 1e-4) continue;
          sentRef.current[key] = nextVal;
          allocatedRef.current.add(key);
          setNativeMotion(`${baseId}:${key}`, nextVal);
        }

        if (nextMask !== boundMaskRef.current) {
          // Ensure any initial values on newly-bound channels are seeded before binding.
          for (let i = 0; i < CHANNEL_KEYS.length; i++) {
            const bit = 1 << i;
            if ((nextMask & bit) === 0) continue;
            const key = CHANNEL_KEYS[i]!;
            if (sentRef.current[key] === undefined && merged[key] !== undefined) {
              const initVal = merged[key]!;
              sentRef.current[key] = initVal;
              allocatedRef.current.add(key);
              setNativeMotion(`${baseId}:${key}`, initVal);
            }
          }
          boundMaskRef.current = nextMask;
          setBoundMask(nextMask);
        }
      },
    }),
    [baseId],
  );

  useLayoutEffect(() => {
    assignRef(motionLayerRef, handle);
    return () => assignRef(motionLayerRef, null);
  }, [handle, motionLayerRef]);

  const cur = stateRef.current;
  const staticStyle = applyStaticLayer(baseStyle, cur);

  let finalStyle: StyleDesc = staticStyle;
  if (boundMask !== 0) {
    const existing = baseStyle.motionBind;
    const list: MotionBindDesc[] = Array.isArray(existing)
      ? [...existing]
      : existing
        ? [existing]
        : [];
    for (let i = 0; i < CHANNEL_KEYS.length; i++) {
      if ((boundMask & (1 << i)) === 0) continue;
      const key = CHANNEL_KEYS[i]!;
      list.push({
        sourceId: `${baseId}:${key}`,
        property: CHANNEL_BIND_PROP[key],
      });
    }
    if (list.length > 0) {
      finalStyle = { ...staticStyle, motionBind: list };
    }
  }

  const mergedProps: Record<string, unknown> = { ...divProps, style: finalStyle };
  return renderElement ? renderElement(mergedProps) : <div {...mergedProps} />;
}

/** The bit of `buttons` for each button of the engine: left, middle, right. */
const HELD = [1, 4, 2] as const;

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
  readonly renderElement?: (props: Record<string, unknown>) => React.ReactElement;
}) {
  const { renderer } = useKazumiGX();
  const capturedRef = useRef(false);
  const explicitCaptureRef = useRef(false);
  const propsRef = useRef(boxProps);
  propsRef.current = boxProps;

  const toSurfaceEvent = (event: EventPayload): HostSurfacePointerEvent => {
    const bounds = renderer?.getElementBounds?.(event.elementId);
    return {
      pointerId: 1,
      pointerType: 'mouse',
      button: event.button ?? 0,
      buttons: capturedRef.current ? (HELD[event.pressedButton ?? 0] ?? 0) : 0,
      altKey: event.modifiers?.alt ?? false,
      shiftKey: event.modifiers?.shift ?? false,
      ctrlKey: event.modifiers?.ctrl ?? false,
      metaKey: event.modifiers?.cmd ?? false,
      clientX: event.x ?? 0,
      clientY: event.y ?? 0,
      rect: {
        left: bounds?.x ?? 0,
        top: bounds?.y ?? 0,
        width: bounds?.width ?? 0,
        height: bounds?.height ?? 0,
      },
      setPointerCapture: () => {
        capturedRef.current = true;
        explicitCaptureRef.current = true;
      },
      hasPointerCapture: () => explicitCaptureRef.current,
      releasePointerCapture: () => {
        explicitCaptureRef.current = false;
      },
    };
  };

  const hasMove = Boolean(boxProps.onPointerMoveEvent);
  const mergedProps: Record<string, unknown> = {
    ...divProps,
    onMouseDown: (event: EventPayload) => {
      if (event.button !== undefined && event.button !== 0) return;
      capturedRef.current = true;
      propsRef.current.onPointerDown?.();
      propsRef.current.onPointerDownEvent?.(toSurfaceEvent(event));
    },
    onMouseMove: hasMove
      ? (event: EventPayload) => {
          propsRef.current.onPointerMoveEvent?.(toSurfaceEvent(event));
        }
      : undefined,
    onMouseUp: (event: EventPayload) => {
      if (!capturedRef.current) return;
      capturedRef.current = false;
      explicitCaptureRef.current = false;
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
