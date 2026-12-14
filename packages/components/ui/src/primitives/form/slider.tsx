/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { sliderContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Stack } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import { KgxSlider, type SliderProps as KitSliderProps } from '../kit/slider.js';
import {
  SliderCompoundContext,
  SliderMark,
  SliderMarks,
  SliderOutput,
  SliderSteps,
  type SliderRenderState,
} from './slider-marks.js';

export { SliderMark, SliderMarks, SliderOutput, SliderSteps, type SliderRenderState };

export interface CompoundSliderProps extends Omit<
  KitSliderProps,
  'value' | 'defaultValue' | 'onChange' | 'onChangeEnd'
> {
  readonly value?: number | readonly number[];
  readonly defaultValue?: number | readonly number[];
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly isDisabled?: boolean;
  readonly formatOptions?: Intl.NumberFormatOptions;
  readonly onChange?: (value: number | number[]) => void;
  readonly onChangeEnd?: (value: number | number[]) => void;
  readonly render?: (
    props: Omit<CompoundSliderProps, 'onChange' | 'onChangeEnd'>,
    state: SliderRenderState,
  ) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: SliderRenderState) => React.ReactNode);
}

export interface ScalarSliderProps extends Omit<
  CompoundSliderProps,
  'value' | 'defaultValue' | 'onChange' | 'onChangeEnd'
> {
  readonly value?: number;
  readonly defaultValue?: number;
  readonly onChange?: (value: number) => void;
  readonly onChangeEnd?: (value: number) => void;
}

function toArray(v: number | readonly number[] | undefined, fallback: number): number[] {
  if (v === undefined) return [fallback];
  return Array.isArray(v) ? [...v] : [v as number];
}

type SliderCallback = ((value: number) => void) | ((value: number | number[]) => void);

type InternalSliderProps = Omit<
  CompoundSliderProps,
  'value' | 'defaultValue' | 'onChange' | 'onChangeEnd'
> & {
  readonly value?: number | readonly number[];
  readonly defaultValue?: number | readonly number[];
  readonly onChange?: SliderCallback;
  readonly onChangeEnd?: SliderCallback;
};

function emitSliderValue(cb: SliderCallback | undefined, payload: number | number[]): void {
  if (!cb) return;
  if (typeof payload === 'number') cb(payload);
  else (cb as (value: number | number[]) => void)(payload);
}

function SliderRoot(props: ScalarSliderProps): React.ReactElement;
function SliderRoot(props: CompoundSliderProps): React.ReactElement;
function SliderRoot(props: InternalSliderProps): React.ReactElement {
  const {
    id,
    value: controlledValue,
    defaultValue,
    min,
    minValue: minValueProp,
    max,
    maxValue: maxValueProp,
    step = 1,
    orientation = 'horizontal',
    disabled,
    isDisabled,
    formatOptions,
    'aria-label': ariaLabel = 'Slider',
    className,
    style,
    onChange,
    onValueChange,
    onChangeEnd,
    render,
    children,
    ...rest
  } = props;

  const minValue = minValueProp ?? min ?? 0;
  const maxValue = maxValueProp ?? max ?? 100;
  const effDisabled = Boolean(isDisabled ?? disabled);
  const isCompound =
    children !== undefined ||
    render !== undefined ||
    orientation === 'vertical' ||
    Array.isArray(controlledValue) ||
    Array.isArray(defaultValue);

  if (!isCompound) {
    const kitProps: KitSliderProps = {
      ...rest,
      id,
      value: typeof controlledValue === 'number' ? controlledValue : undefined,
      defaultValue: typeof defaultValue === 'number' ? defaultValue : undefined,
      min: minValue,
      max: maxValue,
      step,
      disabled: effDisabled,
      'aria-label': ariaLabel,
      className,
      style,
      onChange: (n) => {
        emitSliderValue(onChange, n);
        onValueChange?.(n);
      },
      onChangeEnd: (n) => emitSliderValue(onChangeEnd, n),
    };
    return <KgxSlider {...kitProps} />;
  }

  const isRange = Array.isArray(controlledValue ?? defaultValue);
  const controlledArr =
    controlledValue !== undefined ? toArray(controlledValue, minValue) : undefined;
  const defaultArr = toArray(defaultValue, minValue);

  const [values, setValues] = useControllable<number[]>(controlledArr, defaultArr, (next) => {
    const payload = isRange ? next : (next[0] ?? minValue);
    emitSliderValue(onChange, payload);
    if (typeof payload === 'number') onValueChange?.(payload);
  });

  const formatValue = React.useCallback(
    (v: number) => {
      if (!formatOptions) return String(v);
      try {
        return new Intl.NumberFormat(undefined, formatOptions).format(v);
      } catch {
        return String(v);
      }
    },
    [formatOptions],
  );

  const span = Math.max(1e-9, maxValue - minValue);
  const snap = React.useCallback(
    (v: number) => {
      const clamped = Math.max(minValue, Math.min(maxValue, v));
      const decimals = (String(step).split('.')[1] ?? '').length;
      const stepped = Math.round((clamped - minValue) / step) * step + minValue;
      return Math.max(minValue, Math.min(maxValue, Number(stepped.toFixed(decimals))));
    },
    [maxValue, minValue, step],
  );

  const updateAt = React.useCallback(
    (index: number, nextRaw: number, commit: boolean) => {
      if (effDisabled) return;
      const snapped = snap(nextRaw);
      const next = [...values];
      next[index] = snapped;
      if (next.length === 2) {
        if (index === 0 && next[0]! > next[1]!) next[0] = next[1]!;
        if (index === 1 && next[1]! < next[0]!) next[1] = next[0]!;
      }
      setValues(next);
      if (commit) emitSliderValue(onChangeEnd, isRange ? next : (next[0] ?? minValue));
    },
    [effDisabled, isRange, minValue, onChangeEnd, setValues, snap, values],
  );

  const updateNearest = React.useCallback(
    (ratio: number, commit: boolean) => {
      const target = minValue + Math.max(0, Math.min(1, ratio)) * span;
      let bestIdx = 0;
      let bestDist = Infinity;
      values.forEach((v, i) => {
        const d = Math.abs(v - target);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      });
      updateAt(bestIdx, target, commit);
    },
    [minValue, span, updateAt, values],
  );

  const ratios = values.map((v) => Math.max(0, Math.min(1, (v - minValue) / span)));
  const renderState: SliderRenderState = {
    values,
    getThumbValueLabel: (i) => formatValue(values[i] ?? minValue),
    isDisabled: effDisabled,
  };

  return (
    <SliderCompoundContext.Provider
      value={{
        values,
        minValue,
        maxValue,
        step,
        orientation,
        isDisabled: effDisabled,
        ratios,
        formatValue,
        updateAt,
        updateNearest,
      }}
    >
      {render ? (
        render(props, renderState)
      ) : (
        <Stack
          id={id}
          gapPx={8}
          ariaLabel={ariaLabel}
          className={className}
          dataKind="slider"
          dataAttrs={{ orientation, disabled: effDisabled ? 'true' : undefined }}
          style={composeStyles(
            { layout: orientation === 'vertical' ? { height: px(180) } : { width: pct(100) } },
            style,
          )}
        >
          {typeof children === 'function'
            ? children(renderState)
            : (children ?? (
                <SliderTrack>
                  <SliderFill />
                  {values.map((_, i) => (
                    <SliderThumb key={i} index={i} />
                  ))}
                </SliderTrack>
              ))}
        </Stack>
      )}
    </SliderCompoundContext.Provider>
  );
}

export function SliderTrack({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(SliderCompoundContext);
  const skin = useSkin(sliderContract.name);
  const vertical = ctx?.orientation === 'vertical';
  const draggingRef = React.useRef(false);
  const sizeRef = React.useRef({ width: 220, height: 160 });

  const ratioOf = (ev: HostSurfacePointerEvent) => {
    const w = Math.max(1, ev.rect.width || sizeRef.current.width);
    const h = Math.max(1, ev.rect.height || sizeRef.current.height);
    const localX = ev.clientX - ev.rect.left;
    const localY = ev.clientY - ev.rect.top;
    return vertical ? 1 - localY / h : localX / w;
  };

  return (
    <Box
      className={className}
      dataKind="slider-track"
      onLayout={(s) => {
        if (s.width > 0 && s.height > 0) sizeRef.current = s;
      }}
      onPointerDownEvent={(ev) => {
        if (!ctx?.isDisabled) {
          draggingRef.current = true;
          ctx?.updateNearest(ratioOf(ev), false);
        }
      }}
      onPointerMoveEvent={(ev) => {
        if (draggingRef.current && !ctx?.isDisabled) ctx?.updateNearest(ratioOf(ev), false);
      }}
      onPointerUpEvent={(ev) => {
        if (draggingRef.current) {
          draggingRef.current = false;
          ctx?.updateNearest(ratioOf(ev), true);
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      style={composeStyles(
        skin.style(
          'rail',
          {
            layout: {
              position: 'relative',
              width: vertical ? px(6) : pct(100),
              height: vertical ? pct(100) : px(6),
            },
            material: new SolidMaterial(colorToken('sliderRail')),
            corners: corners(999, 'round'),
            opacity: ctx?.isDisabled ? 0.45 : 1,
            cursor: ctx?.isDisabled ? 'default' : 'pointer',
          },
          ['trough'],
        ),
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function SliderFill({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(SliderCompoundContext);
  const skin = useSkin(sliderContract.name);
  const vertical = ctx?.orientation === 'vertical';
  const ratios = ctx?.ratios ?? [0];
  const start = ratios.length > 1 ? ratios[0]! : 0;
  const end = ratios.length > 1 ? ratios[1]! : ratios[0]!;
  const spanPct = Math.max(0, (end - start) * 100);

  return (
    <Box
      className={className}
      dataKind="slider-fill"
      style={composeStyles(
        skin.style(
          'fill',
          {
            layout: {
              position: 'absolute',
              inset: vertical
                ? { bottom: pct(start * 100), left: px(0), right: px(0) }
                : { left: pct(start * 100), top: px(0), bottom: px(0) },
              width: vertical ? pct(100) : pct(spanPct),
              height: vertical ? pct(spanPct) : pct(100),
            },
            material: new SolidMaterial(colorToken('controlAccent')),
            corners: corners(999, 'round'),
            pointerEvents: 'none',
          },
          ['fill'],
        ),
        style,
      )}
    />
  );
}

export function SliderThumb({
  index = 0,
  name,
  className,
  style,
}: {
  readonly index?: number;
  readonly name?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(SliderCompoundContext);
  const skin = useSkin(sliderContract.name);
  const vertical = ctx?.orientation === 'vertical';
  const ratio = ctx?.ratios[index] ?? 0;
  const val = ctx?.values[index] ?? 0;

  const handleKeyDown = (ev: HostKeyEvent) => {
    if (!ctx || ctx.isDisabled) return;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      ctx.updateAt(index, val + ctx.step, true);
    } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      ctx.updateAt(index, val - ctx.step, true);
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      ctx.updateAt(index, ctx.minValue, true);
    } else if (ev.key === 'End') {
      ev.preventDefault();
      ctx.updateAt(index, ctx.maxValue, true);
    }
  };

  return (
    <Box
      role="slider"
      ariaLabel={name ?? `Slider thumb ${index + 1}`}
      ariaValueMin={ctx?.minValue}
      ariaValueMax={ctx?.maxValue}
      ariaValueNow={val}
      disabled={ctx?.isDisabled}
      style={{
        layout: {
          position: 'absolute',
          width: px(18),
          height: px(18),
          inset: vertical
            ? { bottom: pct(ratio * 100), left: px(-6) }
            : { left: pct(ratio * 100), top: px(-6) },
        },
        transform: vertical ? { translateY: 9 } : { translateX: -9 },
      }}
    >
      <Pressable
        ariaLabel={name ?? `Slider thumb ${index + 1}`}
        disabled={ctx?.isDisabled}
        className={className}
        dataKind="slider-thumb"
        onKeyDown={handleKeyDown}
        style={composeStyles(
          skin.style(
            'thumb',
            {
              layout: { width: px(18), height: px(18), padding: insets(0) },
              material: new SolidMaterial(rgba(255, 255, 255, 1)),
              corners: corners(999, 'round'),
              border: { width: 1.5, style: 'solid', color: colorToken('controlAccent') },
              cursor: ctx?.isDisabled ? 'default' : 'grab',
            },
            ['knob'],
          ),
          style,
        )}
      />
    </Box>
  );
}

export const Slider = Object.assign(SliderRoot, {
  Root: SliderRoot,
  Track: SliderTrack,
  Fill: SliderFill,
  Thumb: SliderThumb,
  Output: SliderOutput,
  Steps: SliderSteps,
  Marks: SliderMarks,
  Mark: SliderMark,
});
