/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Animated, Easing } from 'react-native';
import type { UiMotionSpec } from '@kgx/ir';
import {
  assignRef,
  type HostBoxProps,
  type HostMotionLayerHandle,
  type RenderContext,
} from '@kgx/host';
import { boxAccessibility } from './accessibility.js';
import { nativeStyle } from './style.js';

export type AnimatedViewStyle = ComponentProps<typeof Animated.View>['style'];

/** A loop the declarative contract describes, such as a pulsing dot. */
export function PeriodicMotionBox({
  props,
  motion,
  context,
  children,
}: {
  readonly props: HostBoxProps;
  readonly motion: UiMotionSpec;
  readonly context: RenderContext;
  readonly children: ReactNode;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    progress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.durationMs,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [motion.durationMs, progress]);

  const frames = (value: UiMotionSpec['animate'][keyof UiMotionSpec['animate']]) => {
    if (!Array.isArray(value) || value.length < 2) return undefined;
    const outputRange = value.map((frame) => frame ?? 0);
    const times = motion.times?.length === value.length ? motion.times : undefined;
    return progress.interpolate({
      inputRange: outputRange.map((_, index) => times?.[index] ?? index / (value.length - 1)),
      outputRange,
    });
  };
  const { animate } = motion;
  const opacity = frames(animate.opacity);
  const translateX = frames(animate.x);
  const translateY = frames(animate.y);
  const scale = frames(animate.scale);
  const degrees = frames(animate.rotate);
  const rotate = degrees?.interpolate({
    inputRange: [-360, 360],
    outputRange: ['-360deg', '360deg'],
  });
  return (
    <Animated.View
      {...boxAccessibility(props)}
      nativeID={props.id}
      style={[
        nativeStyle(props.style, context),
        opacity ? { opacity } : null,
        translateX || translateY || scale || rotate
          ? {
              transform: [
                ...(translateX ? [{ translateX }] : []),
                ...(translateY ? [{ translateY }] : []),
                ...(scale ? [{ scale }] : []),
                ...(rotate ? [{ rotate }] : []),
              ],
            }
          : null,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Values a component drives by hand, such as a thumb under a finger, without rendering again. */
export function useImperativeMotion(props: HostBoxProps): AnimatedViewStyle {
  const initial = props.motionLayer;
  const divisor =
    initial?.scaleDivisor !== undefined &&
    Number.isFinite(initial.scaleDivisor) &&
    initial.scaleDivisor > 0
      ? initial.scaleDivisor
      : 1;
  const values = useRef<Record<string, Animated.Value> | null>(null);
  if (!values.current) {
    const always = { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1 };
    values.current = Object.fromEntries(
      Object.entries({ ...always, ...initial })
        .filter(
          (entry): entry is [string, number] =>
            entry[0] !== 'scaleDivisor' && entry[1] !== undefined,
        )
        .map(([key, value]) => [key, new Animated.Value(value)]),
    );
  }
  const current = values.current;
  const [, attach] = useState(0);
  const handle = useMemo<HostMotionLayerHandle>(
    () => ({
      set(next) {
        let added = false;
        for (const [key, value] of Object.entries(next)) {
          if (key === 'scaleDivisor' || value === undefined) continue;
          const existing = current[key];
          if (existing) existing.setValue(value);
          else {
            // A value that appears later, such as a position known only after layout.
            current[key] = new Animated.Value(value);
            added = true;
          }
        }
        if (added) attach((count) => count + 1);
      },
    }),
    [current],
  );
  const { motionLayerRef } = props;
  useLayoutEffect(() => {
    assignRef(motionLayerRef, handle);
    return () => assignRef(motionLayerRef, null);
  }, [handle, motionLayerRef]);

  const { x, y, scale, scaleX, scaleY, ...layout } = current;
  const effectiveScale =
    scale && divisor !== 1
      ? scale.interpolate({ inputRange: [0, divisor], outputRange: [0, 1] })
      : scale;
  return {
    ...layout,
    transform: [
      ...(x ? [{ translateX: x }] : []),
      ...(y ? [{ translateY: y }] : []),
      ...(effectiveScale ? [{ scale: effectiveScale }] : []),
      ...(scaleX ? [{ scaleX }] : []),
      ...(scaleY ? [{ scaleY }] : []),
    ],
  };
}
