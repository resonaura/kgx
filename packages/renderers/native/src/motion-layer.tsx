/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  useKazumiGX,
  type MotionBindDesc,
  type MotionBindProperty,
  type StyleDesc,
} from '@kgx/react';
import { sentValues } from './access/moving.js';
import type { HostMotionLayerHandle, ImperativeLayerValues } from '@kgx/host';
import { assignRef } from '@kgx/host';

type ChannelKey = Exclude<keyof ImperativeLayerValues, 'scaleDivisor'>;
type MutableLayerValues = { -readonly [K in ChannelKey]?: number };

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

function applyStaticLayer(
  baseStyle: StyleDesc,
  cur: ImperativeLayerValues,
  scaleDivisor: number,
): StyleDesc {
  const hasTx = cur.x !== undefined && Math.abs(cur.x) > 1e-4;
  const hasTy = cur.y !== undefined && Math.abs(cur.y) > 1e-4;
  const effS =
    cur.scale !== undefined
      ? cur.scale / scaleDivisor
      : scaleDivisor !== 1
        ? 1 / scaleDivisor
        : undefined;
  const hasS = effS !== undefined && Math.abs(effS - 1) > 1e-4;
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
            ...(hasS ? { scale: effS } : {}),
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

  const stateRef = useRef<MutableLayerValues>({ ...initial });
  const writtenKeysRef = useRef<Set<ChannelKey>>(new Set());
  const sentRef = useRef<Partial<Record<ChannelKey, number>>>({});
  const allocatedRef = useRef<Set<ChannelKey>>(new Set());
  const [boundMask, setBoundMask] = useState(0);
  const [, setFallbackRev] = useState(0);
  const boundMaskRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  // Keep unwritten channels synced with prop updates before the first imperative `.set()`.
  if (initial) {
    for (let i = 0; i < CHANNEL_KEYS.length; i++) {
      const key = CHANNEL_KEYS[i]!;
      if (!writtenKeysRef.current.has(key) && initial[key] !== undefined) {
        stateRef.current[key] = initial[key];
      }
    }
  }

  useLayoutEffect(() => {
    const r = rendererRef.current;
    const mask = boundMaskRef.current;
    // Re-seed previously bound channels synchronously when re-attaching after <React.Activity>
    // hide/show or StrictMode effect replay so Rust MOTION_VALUES stays synced with motionBind.
    if (mask !== 0 && typeof r?.setMotionValue === 'function') {
      for (let i = 0; i < CHANNEL_KEYS.length; i++) {
        if ((mask & (1 << i)) === 0) continue;
        const key = CHANNEL_KEYS[i]!;
        const val = stateRef.current[key];
        if (val === undefined || !Number.isFinite(val)) continue;
        const prev = sentRef.current[key];
        if (prev !== undefined && Math.abs(prev - val) < 1e-4) continue;
        sentRef.current[key] = val;
        allocatedRef.current.add(key);
        r.setMotionValue(`${baseId}:${key}`, val);
        sentValues.set(`${baseId}:${key}`, val);
      }
    }
    const allocated = allocatedRef.current;
    return () => {
      if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      sentRef.current = {};
      for (const ch of allocated) sentValues.delete(`${baseId}:${ch}`);
      const current = rendererRef.current;
      if (
        current?.configureMotionValue &&
        current.isWindowOpen?.() !== false &&
        allocated.size > 0
      ) {
        for (const ch of allocated) {
          try {
            current.configureMotionValue(`${baseId}:${ch}`, '{"kind":"remove"}');
          } catch {
            break;
          }
        }
      }
      allocated.clear();
    };
  }, [baseId, renderer]);

  const handle = useMemo<HostMotionLayerHandle>(
    () => ({
      set(next) {
        const merged = Object.assign(stateRef.current, next);
        for (let i = 0; i < CHANNEL_KEYS.length; i++) {
          const key = CHANNEL_KEYS[i]!;
          if (next[key] !== undefined) writtenKeysRef.current.add(key);
        }
        const r = rendererRef.current;
        if (typeof r?.isWindowOpen === 'function' && !r.isWindowOpen()) return;
        const hasNativeMotion = typeof r?.setMotionValue === 'function';

        if (!hasNativeMotion) {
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
          r.setMotionValue!(`${baseId}:${key}`, nextVal);
          sentValues.set(`${baseId}:${key}`, nextVal);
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
              r.setMotionValue!(`${baseId}:${key}`, initVal);
              sentValues.set(`${baseId}:${key}`, initVal);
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

  // For channels bound to native MotionValues, keep base StyleDesc aligned with the current
  // render's `initial` props so stale mid-animation imperative values are never baked into
  // committed layout styles (e.g. Dock Tile switching drawn 1.5 -> 1 before layout effect runs).
  const scaleDivisor =
    initial?.scaleDivisor !== undefined &&
    Number.isFinite(initial.scaleDivisor) &&
    initial.scaleDivisor > 0
      ? initial.scaleDivisor
      : 1;
  let staticValues: ImperativeLayerValues = stateRef.current;
  if (boundMask !== 0) {
    const fallback: MutableLayerValues = {};
    for (let i = 0; i < CHANNEL_KEYS.length; i++) {
      const key = CHANNEL_KEYS[i]!;
      const value = (boundMask & (1 << i)) !== 0 ? initial?.[key] : stateRef.current[key];
      if (value !== undefined) fallback[key] = value;
    }
    staticValues = fallback;
  }
  const staticStyle = applyStaticLayer(baseStyle, staticValues, scaleDivisor);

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
      if (key === 'scale' && Math.abs(scaleDivisor - 1) > 1e-4) {
        list.push({
          sourceId: `${baseId}:${key}`,
          property: CHANNEL_BIND_PROP[key],
          inputRange: [0, scaleDivisor],
          outputRange: [0, 1],
          clamp: false,
        });
      } else {
        list.push({
          sourceId: `${baseId}:${key}`,
          property: CHANNEL_BIND_PROP[key],
        });
      }
    }
    if (list.length > 0) {
      finalStyle = { ...staticStyle, motionBind: list };
    }
  }

  const mergedProps: Record<string, unknown> = { ...divProps, style: finalStyle };
  return renderElement ? renderElement(mergedProps) : <div {...mergedProps} />;
}
