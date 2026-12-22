/* SPDX-License-Identifier: Apache-2.0. */
import type { ReactNode } from 'react';

export interface SliderTick {
  readonly value: number;
  readonly label?: ReactNode;
}

export function SliderTick(value: number, label?: ReactNode): SliderTick {
  return { value, label };
}

export interface SliderScaleProps {
  readonly min?: number;
  readonly max?: number;
  readonly in?: readonly [number, number];
  readonly step?: number;
  readonly neutralValue?: number;
  readonly enabledBounds?: readonly [number, number];
  readonly ticks?: boolean | readonly (number | SliderTick)[];
  readonly tick?: (value: number) => SliderTick | null | undefined;
  readonly segmented?: boolean;
  readonly onEditingChanged?: (editing: boolean) => void;
}

export const unit = (value: number) => Math.max(0, Math.min(1, value));

export function sliderScale(props: SliderScaleProps) {
  const [lower, upper] = props.in ?? [props.min ?? 0, props.max ?? 100];
  const min = Number.isFinite(lower) ? lower : 0;
  const max = Number.isFinite(upper) && upper > min ? upper : min;
  const span = max - min;
  const increment = props.step ?? (props.segmented ? span / 10 : props.in ? span / 100000 : 1);
  const valid = increment > 0 && Number.isFinite(increment) && span > 0;
  const step = valid ? increment : 1;
  const clamp = (v: number) => (Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min);
  const start = clamp(props.enabledBounds?.[0] ?? min);
  const end = Math.max(start, clamp(props.enabledBounds?.[1] ?? max));
  const ratio = (v: number) => (span > 0 ? unit((clamp(v) - min) / span) : 0);
  const snap = (v: number) => {
    const next = v >= max ? max : min + Math.round((clamp(v) - min) / step) * step;
    return Math.max(start, Math.min(end, Number(next.toPrecision(14))));
  };
  return { min, max, step, start, end, ratio, snap, clamp, disabled: !valid || start >= end };
}

export type SliderScale = ReturnType<typeof sliderScale>;

export function sliderTicks(props: SliderScaleProps, scale: SliderScale): SliderTick[] {
  const { min, max, step } = scale;
  if (props.ticks === false || max <= min) return [];
  const ticks = new Map<number, SliderTick>();
  const add = (item: number | SliderTick | null | undefined) => {
    if (item == null) return;
    const tick = typeof item === 'number' ? SliderTick(item) : item;
    if (Number.isFinite(tick.value) && tick.value >= min && tick.value <= max)
      ticks.set(tick.value, tick);
  };
  if (Array.isArray(props.ticks)) {
    for (const tick of props.ticks) add(tick);
  } else {
    const count = Math.ceil((max - min) / step - 1e-9);
    // Dense scales should never allocate one child per numeric step.
    const limit = props.tick || props.ticks || props.segmented ? 200 : 20;
    if (
      Number.isSafeInteger(count) &&
      count > 0 &&
      count <= limit &&
      (props.step || props.tick || props.ticks || props.segmented)
    ) {
      for (let i = 0; i <= count; i++) {
        const value = i === count ? max : Number((min + i * step).toPrecision(14));
        add(props.tick ? props.tick(value) : value);
      }
    }
  }
  return [...ticks.values()].sort((a, b) => a.value - b.value);
}
