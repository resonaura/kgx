/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useRef, type ReactNode } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import type { HostRangeInputProps } from '@kgx/host';
import { useReachable } from './accessibility.js';
import { toHostKeyEvent } from './press.js';

/** The value under a finger `x` points into a track `width` wide. */
export function rangeValue(
  x: number,
  width: number,
  {
    min,
    max,
    step,
    thumbInset = 0,
  }: Pick<HostRangeInputProps, 'min' | 'max' | 'step' | 'thumbInset'>,
): number | undefined {
  if (!(width > 0) || !Number.isFinite(x)) return undefined;
  const inset = width > 2 * thumbInset ? thumbInset : 0;
  const ratio = Math.max(0, Math.min(1, (x - inset) / (width - 2 * inset)));
  // The ends are always reachable, even when the range is not a whole number of steps.
  if (ratio === 0) return min;
  if (ratio === 1) return max;
  return snap(min + ratio * (max - min), { min, max, step });
}

function snap(
  value: number,
  { min, max, step }: Pick<HostRangeInputProps, 'min' | 'max' | 'step'>,
): number {
  const snapped = step > 0 ? min + Math.round((value - min) / step) * step : value;
  return Math.round(Math.max(min, Math.min(max, snapped)) * 1e6) / 1e6;
}

/**
 * The invisible input over a slider's track. The kit draws the track and thumb. A finger drags it,
 * and a screen reader or a remote moves it a step at a time.
 */
export function NativeRange({ props }: { readonly props: HostRangeInputProps }): ReactNode {
  const { value, min, max, step, disabled, onChange, onChangeEnd, onPressStart, onPressEnd } =
    props;
  const stop = useReachable(!disabled);
  const width = useRef(0);
  const drag = useRef<{
    readonly from: number;
    readonly pageX: number;
    readonly x: number;
    last: number;
  } | null>(null);

  const move = (event: GestureResponderEvent) => {
    const current = drag.current;
    if (!current) return;
    // `locationX` is measured in whichever view is under the finger, so follow the page instead.
    const next = rangeValue(
      current.x + event.nativeEvent.pageX - current.pageX,
      width.current,
      props,
    );
    if (next === undefined || next === current.last) return;
    current.last = next;
    onChange?.(next);
  };
  const nudge = (direction: 1 | -1) => {
    if (disabled) return;
    const next = snap(value + direction * (step > 0 ? step : (max - min) / 20), props);
    if (next === value) return;
    onPressStart?.();
    onChange?.(next);
    onChangeEnd?.(next);
    onPressEnd?.();
  };

  return (
    <View
      nativeID={props.id}
      accessible
      {...stop}
      role="slider"
      accessibilityRole="adjustable"
      aria-label={props.ariaLabel}
      aria-disabled={disabled ?? false}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        if (actionName === 'increment') nudge(1);
        if (actionName === 'decrement') nudge(-1);
      }}
      onKeyDown={(event) => {
        const { key } = toHostKeyEvent(event);
        if (key === 'ArrowRight' || key === 'ArrowUp') nudge(1);
        if (key === 'ArrowLeft' || key === 'ArrowDown') nudge(-1);
      }}
      onLayout={({ nativeEvent: { layout } }) => {
        width.current = layout.width;
      }}
      onStartShouldSetResponder={() => !disabled}
      onMoveShouldSetResponder={() => !disabled}
      // A scroll view around the slider may not take the finger away once a drag has begun.
      onResponderTerminationRequest={() => drag.current === null}
      onResponderGrant={(event) => {
        const { pageX, locationX } = event.nativeEvent;
        drag.current = { from: value, pageX, x: locationX, last: value };
        onPressStart?.();
        move(event);
      }}
      onResponderMove={move}
      onResponderRelease={() => {
        const current = drag.current;
        drag.current = null;
        if (current && current.last !== current.from) onChangeEnd?.(current.last);
        onPressEnd?.();
      }}
      onResponderTerminate={() => {
        const current = drag.current;
        drag.current = null;
        if (current && current.last !== current.from) onChange?.(current.from);
        onPressEnd?.();
      }}
      style={StyleSheet.absoluteFill}
    />
  );
}
