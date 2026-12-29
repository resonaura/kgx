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
import { sliderScale } from '../kit/slider/scale.js';
import { SLIDER_SIZES } from '../../tokens/controls.js';
import { usePlatformControlSize, useControllable } from '../kit/controllable.js';
import { SliderSurface, type SliderProps as KitSliderProps } from '../kit/slider.js';
import {
  SliderCompoundContext,
  SliderMark,
  SliderMarks,
  SliderOutput,
  SliderSteps,
  type SliderRenderState,
} from './slider-marks.js';
import { useSay } from '../provider/language.js';

export { SliderMark, SliderMarks, SliderOutput, SliderSteps, type SliderRenderState };

export interface CompoundSliderProps extends Omit<
  KitSliderProps,
  'value' | 'defaultValue' | 'onChange' | 'onChangeEnd' | 'onValueChange'
> {
  readonly value?: number | readonly number[];
  readonly defaultValue?: number | readonly number[];
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly isDisabled?: boolean;
  readonly formatOptions?: Intl.NumberFormatOptions;
  readonly onChange?: (value: number | number[]) => void;
  readonly onValueChange?: (value: number | number[]) => void;
  readonly onChangeEnd?: (value: number | number[]) => void;
  readonly render?: (
    props: Omit<CompoundSliderProps, 'onChange' | 'onChangeEnd'>,
    state: SliderRenderState,
  ) => React.ReactElement;
  readonly children?: React.ReactNode | ((state: SliderRenderState) => React.ReactNode);
}

export interface ScalarSliderProps extends Omit<
  CompoundSliderProps,
  'value' | 'defaultValue' | 'onChange' | 'onChangeEnd' | 'onValueChange'
> {
  readonly value?: number;
  readonly defaultValue?: number;
  readonly onChange?: (value: number) => void;
  readonly onValueChange?: (value: number) => void;
  readonly onChangeEnd?: (value: number) => void;
}

export interface RangeSliderProps extends Omit<
  CompoundSliderProps,
  'value' | 'defaultValue' | 'onChange' | 'onChangeEnd' | 'onValueChange'
> {
  readonly value?: readonly number[];
  readonly defaultValue?: readonly number[];
  readonly onChange?: (value: number[]) => void;
  readonly onValueChange?: (value: number[]) => void;
  readonly onChangeEnd?: (value: number[]) => void;
}

export type KgxRangeSliderProps = ScalarSliderProps | RangeSliderProps | CompoundSliderProps;

type SliderCallback = ((value: number) => void) | ((value: number[]) => void);
type InternalSliderProps = Omit<
  CompoundSliderProps,
  'onChange' | 'onValueChange' | 'onChangeEnd'
> & {
  readonly onChange?: SliderCallback;
  readonly onValueChange?: SliderCallback;
  readonly onChangeEnd?: SliderCallback;
};

function SliderRoot(props: ScalarSliderProps): React.ReactElement;
function SliderRoot(props: RangeSliderProps): React.ReactElement;
function SliderRoot(props: CompoundSliderProps): React.ReactElement;
function SliderRoot(props: KgxRangeSliderProps): React.ReactElement;
function SliderRoot(props: InternalSliderProps): React.ReactElement {
  const {
    id,
    value,
    defaultValue,
    orientation = 'horizontal',
    formatOptions,
    className,
    style,
    children,
    render,
    onChange,
    onChangeEnd,
    onValueChange,
    ...rest
  } = props;
  const scale = sliderScale({
    ...props,
    min: props.minValue ?? props.min,
    max: props.maxValue ?? props.max,
  });
  const { min: minValue, max: maxValue, step } = scale;
  const size = usePlatformControlSize(props.size ?? props.controlSize);
  const ariaLabel =
    props['aria-label'] ?? (typeof props.label === 'string' ? props.label : 'Slider');
  const effDisabled = Boolean(props.isDisabled ?? props.disabled) || scale.disabled;
  const range = Array.isArray(value ?? defaultValue);
  const emit = (cb: SliderCallback | undefined, next: number[]) => {
    if (range) (cb as RangeSliderProps['onChange'])?.(next);
    else (cb as ScalarSliderProps['onChange'])?.(next[0] ?? minValue);
  };
  const [raw, setValues] = useControllable<number | readonly number[], number[]>(
    value,
    defaultValue ?? minValue,
    (next) => {
      emit(onChange, next);
      emit(onValueChange, next);
    },
  );
  const initial = typeof raw === 'number' ? [raw] : raw.length ? raw : [minValue];
  const values = initial
    .map((v) => Math.max(scale.start, Math.min(scale.end, scale.clamp(v))))
    .sort((a, b) => a - b);
  const updateAt = (index: number, v: number, commit: boolean) => {
    if (effDisabled || index < 0 || index >= values.length) return;
    const next = [...values];
    next[index] = Math.max(
      values[index - 1] ?? scale.start,
      Math.min(values[index + 1] ?? scale.end, scale.snap(v)),
    );
    if (
      next[index] !== values[index] &&
      (!commit || orientation === 'vertical' || children !== undefined || render !== undefined)
    )
      setValues(next);
    if (commit) emit(onChangeEnd, next);
  };
  if (children === undefined && render === undefined && orientation === 'horizontal') {
    return (
      <SliderSurface
        {...rest}
        id={id}
        size={size}
        scale={scale}
        disabled={effDisabled}
        values={values}
        updateAt={updateAt}
        style={style}
        className={className}
      />
    );
  }
  const formatValue = (v: number) => {
    if (!formatOptions) return String(v);
    try {
      return new Intl.NumberFormat(undefined, formatOptions).format(v);
    } catch {
      return String(v);
    }
  };
  const ratios = values.map(scale.ratio);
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
        size,
        accentColor: props.accentColor,
        onEditingChanged: props.onEditingChanged,
      }}
    >
      {render ? (
        render(
          {
            ...rest,
            value,
            defaultValue,
            children,
            orientation,
            formatOptions,
            id,
            style,
            className,
          },
          renderState,
        )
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
  const dim = SLIDER_SIZES[ctx?.size ?? 'sm'];
  const draggingRef = React.useRef<{ pointerId: number; index: number } | null>(null);
  const sizeRef = React.useRef({ width: 220, height: 160 });

  const ratioOf = (ev: HostSurfacePointerEvent) => {
    const w = Math.max(1, ev.rect.width || sizeRef.current.width);
    const h = Math.max(1, ev.rect.height || sizeRef.current.height);
    const localX = ev.clientX - ev.rect.left;
    const localY = ev.clientY - ev.rect.top;
    return vertical ? 1 - localY / h : localX / w;
  };

  const drag = (ev: HostSurfacePointerEvent, commit: boolean) => {
    const active = draggingRef.current;
    if (!ctx || !active || active.pointerId !== ev.pointerId) return;
    ctx.updateAt(active.index, ctx.minValue + ratioOf(ev) * (ctx.maxValue - ctx.minValue), commit);
    if (commit) {
      draggingRef.current = null;
      if (ev.hasPointerCapture()) ev.releasePointerCapture();
      ctx.onEditingChanged?.(false);
    }
  };
  return (
    <Box
      className={className}
      dataKind="slider-track"
      onLayout={(s) => {
        if (s.width > 0 && s.height > 0) sizeRef.current = s;
      }}
      onPointerDownEvent={(ev) => {
        if (!ctx || ctx.isDisabled || ev.button !== 0 || draggingRef.current) return;
        const ratio = ratioOf(ev);
        let best = 0;
        ctx.ratios.forEach((r, i) => {
          const distance = Math.abs((ctx.ratios[best] ?? 0) - ratio);
          if (Math.abs(r - ratio) < distance || (Math.abs(r - ratio) === distance && ratio >= r))
            best = i;
        });
        draggingRef.current = { pointerId: ev.pointerId, index: best };
        ev.setPointerCapture();
        ctx.onEditingChanged?.(true);
        drag(ev, false);
      }}
      onPointerMoveEvent={(ev) => drag(ev, false)}
      onPointerUpEvent={(ev) => drag(ev, true)}
      onPointerCancel={() => {
        if (draggingRef.current) ctx?.onEditingChanged?.(false);
        draggingRef.current = null;
      }}
      style={composeStyles(
        skin.style(
          'rail',
          {
            layout: {
              position: 'relative',
              width: vertical ? px(dim.trackHeight) : pct(100),
              height: vertical ? pct(100) : px(dim.trackHeight),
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
            material: new SolidMaterial(ctx?.accentColor ?? colorToken('controlAccent')),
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
  const t = useSay();
  const ctx = React.useContext(SliderCompoundContext);
  const skin = useSkin(sliderContract.name);
  const vertical = ctx?.orientation === 'vertical';
  const dim = SLIDER_SIZES[ctx?.size ?? 'sm'];
  const w = vertical ? dim.thumbHeight : dim.thumbWidth;
  const h = vertical ? dim.thumbWidth : dim.thumbHeight;
  const offset = (dim.trackHeight - dim.thumbHeight) / 2;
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
      ariaLabel={name ?? t('Slider thumb {index}', { index: index + 1 })}
      ariaValueMin={ctx?.values[index - 1] ?? ctx?.minValue}
      ariaValueMax={ctx?.values[index + 1] ?? ctx?.maxValue}
      ariaValueNow={val}
      disabled={ctx?.isDisabled}
      style={{
        layout: {
          position: 'absolute',
          width: px(w),
          height: px(h),
          inset: vertical
            ? { bottom: pct(ratio * 100), left: px(offset) }
            : { left: pct(ratio * 100), top: px(offset) },
        },
        transform: vertical ? { translateY: h / 2 } : { translateX: -w / 2 },
      }}
    >
      <Pressable
        ariaLabel={name ?? t('Slider thumb {index}', { index: index + 1 })}
        disabled={ctx?.isDisabled}
        className={className}
        dataKind="slider-thumb"
        onKeyDown={handleKeyDown}
        style={composeStyles(
          skin.style(
            'thumb',
            {
              layout: { width: px(w), height: px(h), padding: insets(0) },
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
