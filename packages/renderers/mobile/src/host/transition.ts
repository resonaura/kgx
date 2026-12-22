/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, type EasingFunction } from 'react-native';
import type { UiMotionEase, UiMotionSpec, UiMotionValue } from '@kgx/ir';
import type { AnimatedViewStyle } from './motion.js';

/** What a view can animate. A blur or a mask that moves has no counterpart in React Native. */
const KEYS = ['opacity', 'left', 'x', 'y', 'scale', 'scaleX', 'scaleY', 'rotate'] as const;
type Key = (typeof KEYS)[number];

const NAMED: Readonly<Record<Extract<UiMotionEase, string>, EasingFunction>> = {
  linear: Easing.linear,
  ease: Easing.ease,
  easeIn: Easing.in(Easing.ease),
  easeOut: Easing.out(Easing.ease),
  easeInOut: Easing.inOut(Easing.ease),
  circIn: Easing.in(Easing.circle),
  circOut: Easing.out(Easing.circle),
  circInOut: Easing.inOut(Easing.circle),
  backIn: Easing.in(Easing.back()),
  backOut: Easing.out(Easing.back()),
  backInOut: Easing.inOut(Easing.back()),
};

function easing(ease: UiMotionEase | undefined): EasingFunction {
  if (ease === undefined) return NAMED.easeOut;
  return typeof ease === 'string' ? NAMED[ease] : Easing.bezier(...ease);
}

const frames = (value: UiMotionValue): readonly (number | null)[] =>
  typeof value === 'number' ? [value] : value;

/** Where a value comes to rest. */
function target(value: UiMotionValue): number {
  return frames(value).findLast((frame) => frame !== null) ?? 0;
}

/** One value on its way through its frames. The first of several is where it starts. */
function run(
  value: Animated.Value,
  key: Key,
  to: UiMotionValue,
  motion: UiMotionSpec,
  still: boolean,
  useNativeDriver: boolean,
): Animated.CompositeAnimation {
  const group = key === 'opacity' ? 'opacity' : 'transform';
  const duration = still ? 0 : (motion.propertyDurationsMs?.[group] ?? motion.durationMs);
  const ease = easing(motion.propertyEases?.[group] ?? motion.ease);
  const path = frames(to);
  if (path.length === 1 || still) {
    return Animated.timing(value, {
      toValue: target(to),
      duration,
      delay: still ? 0 : (motion.delayMs ?? 0),
      easing: ease,
      useNativeDriver,
    });
  }
  const times = motion.times?.length === path.length ? motion.times : undefined;
  const at = (index: number) => times?.[index] ?? index / (path.length - 1);
  if (path[0] !== null && path[0] !== undefined) value.setValue(path[0]);
  return Animated.sequence([
    Animated.delay(motion.delayMs ?? 0),
    ...path.slice(1).flatMap((frame, index) =>
      frame === null
        ? [Animated.delay((at(index + 1) - at(index)) * duration)]
        : [
            Animated.timing(value, {
              toValue: frame,
              duration: (at(index + 1) - at(index)) * duration,
              easing: ease,
              useNativeDriver,
            }),
          ],
    ),
  ]);
}

/**
 * Moves a view to what its motion asks for: from `initial` when it appears, and from wherever it is
 * when the target changes. Without motion the view goes there at once.
 */
export function useTransition(
  motion: UiMotionSpec | undefined,
  fixed: AnimatedViewStyle & { readonly transform?: unknown },
  reducedMotion: boolean,
): AnimatedViewStyle {
  const values = useRef(new Map<Key, Animated.Value>()).current;
  const seen = useRef('');
  if (motion) {
    for (const key of KEYS) {
      const to = motion.animate[key];
      if (to === undefined || values.has(key)) continue;
      const from = motion.initial ? motion.initial[key] : undefined;
      values.set(key, new Animated.Value(reducedMotion ? target(to) : (from ?? target(to))));
    }
  }
  const signature = motion ? JSON.stringify([motion.animate, motion.durationMs]) : '';
  const latest = useRef(motion);
  latest.current = motion;
  useEffect(() => {
    const current = latest.current;
    if (!current || seen.current === signature) return;
    const first = seen.current === '';
    seen.current = signature;
    // A view that is asked to start where it ends has nothing to do yet.
    if (first && !current.initial && !Object.values(current.animate).some(Array.isArray)) return;
    // One view has one driver, and the native one knows no layout properties.
    const native = !values.has('left');
    const running = Animated.parallel(
      [...values].flatMap(([key, value]) => {
        const to = current.animate[key];
        return to === undefined ? [] : [run(value, key, to, current, reducedMotion, native)];
      }),
    );
    running.start();
    // The next target takes over from wherever this one got to.
  }, [reducedMotion, signature, values]);

  return useMemo(() => {
    const of = (key: Key) => values.get(key);
    const rotate = of('rotate')?.interpolate({
      inputRange: [-360, 360],
      outputRange: ['-360deg', '360deg'],
    });
    const opacity = of('opacity');
    const left = of('left');
    const moves = [
      ...(of('x') ? [{ translateX: of('x') }] : []),
      ...(of('y') ? [{ translateY: of('y') }] : []),
      ...(of('scale') ? [{ scale: of('scale') }] : []),
      ...(of('scaleX') ? [{ scaleX: of('scaleX') }] : []),
      ...(of('scaleY') ? [{ scaleY: of('scaleY') }] : []),
      ...(rotate ? [{ rotate }] : []),
    ];
    const own = Array.isArray(fixed.transform) ? fixed.transform : [];
    const origin =
      motion?.originX !== undefined || motion?.originY !== undefined
        ? [`${(motion.originX ?? 0.5) * 100}%`, `${(motion.originY ?? 0.5) * 100}%`, 0]
        : undefined;
    return {
      ...(opacity ? { opacity } : {}),
      ...(left ? { left } : {}),
      ...(moves.length > 0 ? { transform: [...moves, ...own] } : {}),
      ...(origin ? { transformOrigin: origin } : {}),
    } as AnimatedViewStyle;
    // Values are stable; only the parts the view states itself can change.
  }, [fixed.transform, motion?.originX, motion?.originY, values, signature]);
}
