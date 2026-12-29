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
  transparentColor,
  type KgxColorSpace,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import {
  ColorModel,
  ColorPickerContext,
  parseColor,
  type ColorChannel,
  type ColorInput,
} from './utils.js';
import { useSay } from '../provider/language.js';

interface ColorAreaCtx {
  readonly color: ColorModel;
  readonly xRatio: number;
  readonly yRatio: number;
  readonly isDisabled: boolean;
  readonly stepXY: (dx: number, dy: number) => void;
}

const ColorAreaContext = React.createContext<ColorAreaCtx | null>(null);

export interface ColorAreaProps {
  readonly id?: string;
  readonly value?: ColorInput;
  readonly defaultValue?: ColorInput;
  readonly onChange?: (color: ColorModel) => void;
  readonly onChangeEnd?: (color: ColorModel) => void;
  readonly xChannel?: ColorChannel;
  readonly yChannel?: ColorChannel;
  readonly colorSpace?: KgxColorSpace;
  readonly isDisabled?: boolean;
  readonly showDots?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ColorAreaRoot({
  id,
  value: controlledValue,
  defaultValue = '#3B82F6',
  onChange,
  onChangeEnd,
  xChannel = 'saturation',
  yChannel = 'brightness',
  colorSpace = 'hsb',
  isDisabled = false,
  showDots = false,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: ColorAreaProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Color area');
  const { theme } = useKgxUi();
  const picker = React.useContext(ColorPickerContext);
  const controlledModel = React.useMemo(() => {
    const raw = controlledValue !== undefined ? parseColor(controlledValue) : picker?.color;
    return raw ? raw.toFormat(colorSpace) : undefined;
  }, [colorSpace, controlledValue, picker?.color]);
  const initialModel = React.useMemo(
    () => parseColor(defaultValue).toFormat(colorSpace),
    [colorSpace, defaultValue],
  );

  const [color, setColor] = useControllable(controlledModel, initialModel, (next) => {
    picker?.setColor(next);
    onChange?.(next);
  });

  const effDisabled = isDisabled || Boolean(picker?.isDisabled);
  const xRange = color.getChannelRange(xChannel);
  const yRange = color.getChannelRange(yChannel);
  const xVal = color.getChannelValue(xChannel);
  const yVal = color.getChannelValue(yChannel);
  const xRatio = Math.max(
    0,
    Math.min(1, (xVal - xRange.minValue) / Math.max(1e-9, xRange.maxValue - xRange.minValue)),
  );
  const yRatio = Math.max(
    0,
    Math.min(1, (yVal - yRange.minValue) / Math.max(1e-9, yRange.maxValue - yRange.minValue)),
  );

  const draggingRef = React.useRef(false);
  const sizeRef = React.useRef({ width: 220, height: 160 });

  const updateFromRatios = React.useCallback(
    (xr: number, yr: number, commit: boolean) => {
      if (effDisabled) return;
      const nx =
        xRange.minValue + Math.max(0, Math.min(1, xr)) * (xRange.maxValue - xRange.minValue);
      const ny =
        yRange.minValue + Math.max(0, Math.min(1, yr)) * (yRange.maxValue - yRange.minValue);
      const next = color
        .withChannelValue(xChannel, Math.round(nx))
        .withChannelValue(yChannel, Math.round(ny));
      setColor(next);
      if (commit) {
        picker?.commitColor(next);
        onChangeEnd?.(next);
      }
    },
    [
      color,
      effDisabled,
      onChangeEnd,
      picker,
      setColor,
      xChannel,
      xRange.maxValue,
      xRange.minValue,
      yChannel,
      yRange.maxValue,
      yRange.minValue,
    ],
  );

  const stepXY = React.useCallback(
    (dx: number, dy: number) => {
      if (effDisabled) return;
      const next = color
        .withChannelValue(xChannel, xVal + dx * xRange.step)
        .withChannelValue(yChannel, yVal + dy * yRange.step);
      setColor(next);
      picker?.commitColor(next);
      onChangeEnd?.(next);
    },
    [
      color,
      effDisabled,
      onChangeEnd,
      picker,
      setColor,
      xChannel,
      xRange.step,
      xVal,
      yChannel,
      yRange.step,
      yVal,
    ],
  );

  const ratioOf = (ev: HostSurfacePointerEvent): readonly [number, number] => {
    const w = Math.max(1, ev.rect.width || sizeRef.current.width);
    const h = Math.max(1, ev.rect.height || sizeRef.current.height);
    const localX = ev.clientX - ev.rect.left;
    const localY = ev.clientY - ev.rect.top;
    return [localX / w, 1 - localY / h];
  };

  const pureHue = color
    .toFormat('hsb')
    .withChannelValue('saturation', 100)
    .withChannelValue('brightness', 100)
    .toIrColor();

  return (
    <ColorAreaContext.Provider value={{ color, xRatio, yRatio, isDisabled: effDisabled, stepXY }}>
      <Box
        id={id}
        ariaLabel={ariaLabel}
        className={className}
        dataKind="color-area"
        dataAttrs={{ dots: showDots ? 'true' : undefined }}
        onLayout={(size) => {
          if (size.width > 0 && size.height > 0) sizeRef.current = size;
        }}
        onPointerDownEvent={(ev) => {
          if (effDisabled) return;
          ev.setPointerCapture();
          draggingRef.current = true;
          const [xr, yr] = ratioOf(ev);
          updateFromRatios(xr, yr, false);
        }}
        onPointerMoveEvent={(ev) => {
          if (!draggingRef.current || effDisabled) return;
          const [xr, yr] = ratioOf(ev);
          updateFromRatios(xr, yr, false);
        }}
        onPointerUpEvent={(ev) => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          const [xr, yr] = ratioOf(ev);
          updateFromRatios(xr, yr, true);
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        style={composeStyles(
          {
            layout: { position: 'relative', width: px(220), height: px(160), overflow: 'hidden' },
            material: new GradientMaterial(
              [
                { offset: 0, color: rgba(255, 255, 255, 1) },
                { offset: 1, color: pureHue },
              ],
              90,
            ),
            corners: corners(theme.palette.radii.field),
            border: { width: 1, style: 'solid', color: colorToken('border') },
            opacity: effDisabled ? 0.45 : 1,
            cursor: effDisabled ? 'default' : 'pointer',
          },
          style,
        )}
      >
        <Box
          ariaHidden
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            material: new GradientMaterial(
              [
                { offset: 0, color: transparentColor },
                { offset: 1, color: rgba(0, 0, 0, 1) },
              ],
              180,
            ),
            pointerEvents: 'none',
          }}
        />
        {children ?? <ColorAreaThumb />}
      </Box>
    </ColorAreaContext.Provider>
  );
}

export function ColorAreaThumb({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const t = useSay();
  const ctx = React.useContext(ColorAreaContext);
  const handleKeyDown = (event: HostKeyEvent) => {
    if (!ctx || ctx.isDisabled) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      ctx.stepXY(2, 0);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      ctx.stepXY(-2, 0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      ctx.stepXY(0, 2);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      ctx.stepXY(0, -2);
    }
  };
  return (
    <Pressable
      role="slider"
      ariaLabel={t('Color selector')}
      disabled={ctx?.isDisabled}
      className={className}
      dataKind="color-area-thumb"
      onKeyDown={handleKeyDown}
      style={composeStyles(
        {
          layout: {
            position: 'absolute',
            width: px(18),
            height: px(18),
            inset: {
              left: pct((ctx?.xRatio ?? 0) * 100),
              top: pct((1 - (ctx?.yRatio ?? 0)) * 100),
            },
            padding: insets(0),
          },
          material: new SolidMaterial(ctx ? ctx.color.toIrColor() : colorToken('accent')),
          corners: corners(999, 'round'),
          border: { width: 2, style: 'solid', color: rgba(255, 255, 255, 1) },
          transform: { translateX: -9, translateY: -9 },
          cursor: ctx?.isDisabled ? 'default' : 'grab',
        },
        style,
      )}
    />
  );
}

export const ColorArea = Object.assign(ColorAreaRoot, {
  Thumb: ColorAreaThumb,
});
