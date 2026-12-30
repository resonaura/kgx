/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useRef } from 'react';
import { useKazumiGX, type EventPayload, type KeyEvent } from '@kgx/react';
import type { HostRangeInputProps } from '@kgx/host';
import { tellFieldPress } from './pressable/surface.js';

export function KgxRange({
  id,
  value,
  min,
  max,
  step,
  thumbInset = 0,
  disabled,
  ariaLabel,
  onPressStart,
  onPressEnd,
  onChange,
  onChangeEnd,
}: HostRangeInputProps) {
  const { renderer } = useKazumiGX();
  const dragStart = useRef<number | null>(null);
  const normalize = (next: number) => {
    const snapped = min + Math.round((next - min) / step) * step;
    return Math.round(Math.max(min, Math.min(max, snapped)) * 1e6) / 1e6;
  };
  const position = (event: EventPayload) => {
    const bounds = renderer?.getElementBounds?.(event.elementId);
    if (!bounds || bounds.width <= 0 || event.x === undefined) return undefined;
    const inset = bounds.width > 2 * thumbInset ? thumbInset : 0;
    const ratio = Math.max(
      0,
      Math.min(1, (event.x - bounds.x - inset) / (bounds.width - 2 * inset)),
    );
    if (ratio === 0) return min;
    if (ratio === 1) return max;
    return normalize(min + ratio * (max - min));
  };
  const cancel = () => {
    const previous = dragStart.current;
    dragStart.current = null;
    if (previous !== null) {
      onPressEnd?.();
      onChange?.(previous);
    }
  };
  const commit = (next: number) => {
    onChange?.(next);
    onChangeEnd?.(next);
  };
  const keyDown = (event: KeyEvent) => {
    const key = event.key?.toLowerCase();
    const adjust = (next: number) => {
      onPressStart?.();
      commit(next);
      onPressEnd?.();
    };
    if (key === 'left' || key === 'down') adjust(normalize(value - step));
    else if (key === 'right' || key === 'up') adjust(normalize(value + step));
    else if (key === 'home') adjust(min);
    else if (key === 'end') adjust(max);
    else if (key === 'escape' && dragStart.current !== null) cancel();
    else return;
    event.preventDefault();
  };
  const inactive = disabled || !(step > 0) || !(max > min);
  return (
    <div
      testId={id}
      role="slider"
      aria-label={ariaLabel}
      aria-valuetext={String(value)}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-disabled={inactive}
      tabIndex={inactive ? -1 : 0}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: '100%',
        height: '100%',
        cursor: inactive ? 'default' : 'pointer',
        focusVisible: { outlineColor: '#9bb6ff', outlineWidth: 2 },
      }}
      onMouseDown={
        inactive
          ? undefined
          : (event: EventPayload) => {
              if (event.button !== undefined && event.button !== 0) return;
              tellFieldPress(event);
              const next = position(event);
              if (next === undefined) return;
              dragStart.current = value;
              onPressStart?.();
              renderer?.focusElement?.(event.elementId);
              onChange?.(next);
            }
      }
      onMouseMove={
        inactive
          ? undefined
          : (event: EventPayload) => {
              if (dragStart.current === null) return;
              const next = position(event);
              if (next !== undefined) onChange?.(next);
            }
      }
      onMouseUp={
        inactive
          ? undefined
          : (event: EventPayload) => {
              if (dragStart.current === null || (event.button !== undefined && event.button !== 0))
                return;
              const next = position(event);
              dragStart.current = null;
              onPressEnd?.();
              if (next !== undefined) {
                commit(next);
              }
            }
      }
      onBlur={() => {
        if (dragStart.current !== null) {
          dragStart.current = null;
          onPressEnd?.();
        }
      }}
      onKeyDown={inactive ? undefined : keyDown}
    />
  );
}
