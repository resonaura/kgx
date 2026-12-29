/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type ColorValue,
  type KgxColorSpace,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Stack, Text } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import {
  ColorModel,
  ColorPickerContext,
  formatChannelValue,
  parseColor,
  type ColorChannel,
  type ColorInput,
} from './utils.js';
import { useSay } from '../provider/language.js';

interface ColorSliderCtx {
  readonly color: ColorModel;
  readonly channel: ColorChannel;
  readonly orientation: 'horizontal' | 'vertical';
  readonly ratio: number;
  readonly valueText: string;
  readonly isDisabled: boolean;
  readonly updateRatio: (ratio: number, commit: boolean) => void;
  readonly stepBy: (steps: number) => void;
}

const ColorSliderContext = React.createContext<ColorSliderCtx | null>(null);

export interface ColorSliderProps {
  readonly id?: string;
  readonly channel: ColorChannel;
  readonly colorSpace?: KgxColorSpace;
  readonly value?: ColorInput;
  readonly defaultValue?: ColorInput;
  readonly onChange?: (color: ColorModel) => void;
  readonly onChangeEnd?: (color: ColorModel) => void;
  readonly orientation?: 'horizontal' | 'vertical';
  readonly isDisabled?: boolean;
  readonly name?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?:
    | React.ReactNode
    | ((state: { readonly color: ColorModel; readonly valueText: string }) => React.ReactNode);
}

function buildChannelStops(
  color: ColorModel,
  channel: ColorChannel,
): readonly { readonly offset: number; readonly color: ColorValue }[] {
  if (channel === 'hue') {
    const base = color
      .toFormat('hsb')
      .withChannelValue('saturation', 100)
      .withChannelValue('brightness', 100);
    return [0, 60, 120, 180, 240, 300, 360].map((deg, idx) => ({
      offset: idx / 6,
      color: base.withChannelValue('hue', deg === 360 ? 0 : deg).toIrColor(),
    }));
  }
  const range = color.getChannelRange(channel);
  const start = color.withChannelValue(channel, range.minValue);
  const mid = color.withChannelValue(channel, (range.minValue + range.maxValue) / 2);
  const end = color.withChannelValue(channel, range.maxValue);
  return [
    { offset: 0, color: start.toIrColor() },
    { offset: 0.5, color: mid.toIrColor() },
    { offset: 1, color: end.toIrColor() },
  ];
}

function ColorSliderRoot({
  id,
  channel,
  colorSpace,
  value: controlledValue,
  defaultValue = '#3B82F6',
  onChange,
  onChangeEnd,
  orientation = 'horizontal',
  isDisabled = false,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: ColorSliderProps): React.ReactElement {
  const t = useSay();
  const picker = React.useContext(ColorPickerContext);
  const controlledModel = React.useMemo(() => {
    const raw = controlledValue !== undefined ? parseColor(controlledValue) : picker?.color;
    return raw && colorSpace ? raw.toFormat(colorSpace) : raw;
  }, [colorSpace, controlledValue, picker?.color]);

  const initialModel = React.useMemo(() => {
    const parsed = parseColor(defaultValue);
    return colorSpace ? parsed.toFormat(colorSpace) : parsed;
  }, [colorSpace, defaultValue]);

  const [color, setColor] = useControllable(controlledModel, initialModel, (next) => {
    picker?.setColor(next);
    onChange?.(next);
  });

  const effDisabled = isDisabled || Boolean(picker?.isDisabled);
  const range = color.getChannelRange(channel);
  const val = color.getChannelValue(channel);
  const ratio = Math.max(
    0,
    Math.min(1, (val - range.minValue) / Math.max(1e-9, range.maxValue - range.minValue)),
  );
  const valueText = formatChannelValue(color, channel);

  const updateRatio = React.useCallback(
    (nextRatio: number, commit: boolean) => {
      if (effDisabled) return;
      const clamped = Math.max(0, Math.min(1, nextRatio));
      const rawVal = range.minValue + clamped * (range.maxValue - range.minValue);
      const snapped = Math.round(rawVal / range.step) * range.step;
      const next = color.withChannelValue(channel, snapped);
      setColor(next);
      if (commit) {
        picker?.commitColor(next);
        onChangeEnd?.(next);
      }
    },
    [
      channel,
      color,
      effDisabled,
      onChangeEnd,
      picker,
      range.maxValue,
      range.minValue,
      range.step,
      setColor,
    ],
  );

  const stepBy = React.useCallback(
    (steps: number) => {
      if (effDisabled) return;
      const next = color.withChannelValue(channel, val + steps * range.step);
      setColor(next);
      picker?.commitColor(next);
      onChangeEnd?.(next);
    },
    [channel, color, effDisabled, onChangeEnd, picker, range.step, setColor, val],
  );

  return (
    <ColorSliderContext.Provider
      value={{
        color,
        channel,
        orientation,
        ratio,
        valueText,
        isDisabled: effDisabled,
        updateRatio,
        stepBy,
      }}
    >
      <Stack
        id={id}
        gapPx={6}
        ariaLabel={ariaLabel ?? t('{channel} slider', { channel })}
        className={className}
        dataKind="color-slider"
        style={composeStyles(
          { layout: orientation === 'vertical' ? { width: px(28) } : { width: pct(100) } },
          style,
        )}
      >
        {typeof children === 'function'
          ? children({ color, valueText })
          : (children ?? (
              <ColorSliderTrack>
                <ColorSliderThumb />
              </ColorSliderTrack>
            ))}
      </Stack>
    </ColorSliderContext.Provider>
  );
}

export function ColorSliderOutput({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(ColorSliderContext);
  return (
    <Text semantic="output" mono size={12} tone="secondary" className={className} style={style}>
      {children ?? ctx?.valueText}
    </Text>
  );
}

export function ColorSliderTrack({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(ColorSliderContext);
  const draggingRef = React.useRef(false);
  const sizeRef = React.useRef({ width: 200, height: 24 });
  const vertical = ctx?.orientation === 'vertical';

  const stops = React.useMemo(() => (ctx ? buildChannelStops(ctx.color, ctx.channel) : []), [ctx]);

  const ratioFromEvent = (event: HostSurfacePointerEvent): number => {
    const w = Math.max(1, event.rect.width || sizeRef.current.width);
    const h = Math.max(1, event.rect.height || sizeRef.current.height);
    const localX = event.clientX - event.rect.left;
    const localY = event.clientY - event.rect.top;
    return vertical ? 1 - localY / h : localX / w;
  };

  return (
    <Box
      className={className}
      dataKind="color-slider-track"
      onLayout={(size) => {
        if (size.width > 0 && size.height > 0) sizeRef.current = size;
      }}
      onPointerDownEvent={(ev) => {
        if (ctx?.isDisabled) return;
        ev.setPointerCapture();
        draggingRef.current = true;
        ctx?.updateRatio(ratioFromEvent(ev), false);
      }}
      onPointerMoveEvent={(ev) => {
        if (!draggingRef.current || ctx?.isDisabled) return;
        ctx?.updateRatio(ratioFromEvent(ev), false);
      }}
      onPointerUpEvent={(ev) => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        ctx?.updateRatio(ratioFromEvent(ev), true);
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            width: vertical ? px(20) : pct(100),
            height: vertical ? px(160) : px(20),
          },
          material: new GradientMaterial(stops, vertical ? 0 : 90),
          corners: corners(999, 'round'),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          opacity: ctx?.isDisabled ? 0.45 : 1,
          cursor: ctx?.isDisabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children ?? <ColorSliderThumb />}
    </Box>
  );
}

export function ColorSliderThumb({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const ctx = React.useContext(ColorSliderContext);
  const vertical = ctx?.orientation === 'vertical';
  const posPct = (ctx?.ratio ?? 0) * 100;

  const handleKeyDown = (event: HostKeyEvent) => {
    if (!ctx || ctx.isDisabled) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      ctx.stepBy(1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      ctx.stepBy(-1);
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      ctx.stepBy(10);
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      ctx.stepBy(-10);
    } else if (event.key === 'Home') {
      event.preventDefault();
      ctx.updateRatio(0, true);
    } else if (event.key === 'End') {
      event.preventDefault();
      ctx.updateRatio(1, true);
    }
  };

  return (
    <Box
      role="slider"
      ariaLabel={ctx?.channel ?? t('Color channel')}
      ariaValueNow={ctx ? ctx.color.getChannelValue(ctx.channel) : 0}
      ariaValueMin={ctx ? ctx.color.getChannelRange(ctx.channel).minValue : 0}
      ariaValueMax={ctx ? ctx.color.getChannelRange(ctx.channel).maxValue : 100}
      disabled={ctx?.isDisabled}
      style={{
        layout: {
          position: 'absolute',
          width: px(18),
          height: px(18),
          inset: vertical
            ? { top: pct(100 - posPct), left: px(0) }
            : { left: pct(posPct), top: px(0) },
        },
        transform: vertical ? { translateY: -9 } : { translateX: -9 },
      }}
    >
      <Pressable
        ariaLabel={ctx?.channel ?? t('Color channel')}
        disabled={ctx?.isDisabled}
        className={className}
        dataKind="color-slider-thumb"
        onKeyDown={handleKeyDown}
        style={composeStyles(
          {
            layout: { width: px(18), height: px(18), padding: insets(0) },
            material: new SolidMaterial(ctx ? ctx.color.toIrColor() : colorToken('accent')),
            corners: corners(999, 'round'),
            border: { width: 2, style: 'solid', color: rgba(255, 255, 255, 1) },
            cursor: ctx?.isDisabled ? 'default' : 'grab',
          },
          style,
        )}
      />
    </Box>
  );
}

export const ColorSlider = Object.assign(ColorSliderRoot, {
  Output: ColorSliderOutput,
  Track: ColorSliderTrack,
  Thumb: ColorSliderThumb,
});
