/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { Box, Grid, Pressable, Row } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useControllable } from '../kit/controllable.js';
import { ColorModel, ColorPickerContext, parseColor, type ColorInput } from './utils.js';
import { useSay } from '../provider/language.js';

const SWATCH_SIZE: Readonly<Record<ControlSize, number>> = { sm: 20, md: 28, lg: 36 };

export interface ColorSwatchProps {
  readonly id?: string;
  readonly color?: ColorInput;
  readonly colorName?: string;
  readonly shape?: 'circle' | 'square';
  readonly size?: ControlSize;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: ColorSwatchProps) => React.ReactElement;
}

/** Accessible color preview swatch with subtle checkerboard backdrop for translucent colors. */
export function ColorSwatch(props: ColorSwatchProps): React.ReactElement {
  const picker = React.useContext(ColorPickerContext);
  const {
    id,
    color: rawColor,
    colorName,
    shape = 'square',
    size = 'md',
    'aria-label': ariaLabel,
    className,
    style,
    render,
  } = props;
  if (render) return render(props);
  const model =
    rawColor !== undefined ? parseColor(rawColor) : (picker?.color ?? parseColor('#3B82F6'));
  const dim = SWATCH_SIZE[size];
  const radius = shape === 'circle' ? 999 : Math.max(4, Math.round(dim * 0.24));

  return (
    <Box
      id={id}
      role="img"
      ariaLabel={ariaLabel ?? colorName ?? model.toString('hex')}
      className={className}
      dataKind="color-swatch"
      style={composeStyles(
        {
          layout: {
            position: 'relative',
            display: 'inline-flex',
            width: px(dim),
            height: px(dim),
            overflow: 'hidden',
            flexShrink: 0,
          },
          material: new SolidMaterial(rgba(200, 200, 200, 0.35)),
          corners: corners(radius, 'round'),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      <Box
        ariaHidden
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: new SolidMaterial(model.toIrColor()),
        }}
      />
    </Box>
  );
}

interface SwatchPickerCtx {
  readonly selectedHex: string;
  readonly select: (color: ColorModel) => void;
  readonly size: ControlSize;
  readonly variant: 'circle' | 'square';
  readonly isDisabled: boolean;
}

const SwatchPickerContext = React.createContext<SwatchPickerCtx | null>(null);
const SwatchItemContext = React.createContext<{
  readonly color: ColorModel;
  readonly isSelected: boolean;
} | null>(null);

export interface ColorSwatchPickerProps {
  readonly id?: string;
  readonly value?: ColorInput;
  readonly defaultValue?: ColorInput;
  readonly onChange?: (color: ColorModel) => void;
  readonly size?: ControlSize;
  readonly variant?: 'circle' | 'square';
  readonly layout?: 'grid' | 'stack';
  readonly columns?: number;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ColorSwatchPickerRoot({
  id,
  value: controlledValue,
  defaultValue = '#3B82F6',
  onChange,
  size = 'md',
  variant = 'circle',
  layout = 'stack',
  columns = 6,
  isDisabled = false,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: ColorSwatchPickerProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Color swatches');
  const picker = React.useContext(ColorPickerContext);
  const controlledModel =
    controlledValue !== undefined ? parseColor(controlledValue) : picker?.color;
  const [selected, setSelected] = useControllable(
    controlledModel,
    parseColor(defaultValue),
    (next) => {
      picker?.setColor(next);
      picker?.commitColor(next);
      onChange?.(next);
    },
  );

  const ctxVal: SwatchPickerCtx = {
    selectedHex: selected.toString('hexa'),
    select: (next) => {
      if (!isDisabled) setSelected(next);
    },
    size,
    variant,
    isDisabled,
  };

  return (
    <SwatchPickerContext.Provider value={ctxVal}>
      {layout === 'grid' ? (
        <Grid
          id={id}
          role="listbox"
          ariaLabel={ariaLabel}
          columns={columns}
          gapPx={8}
          className={className}
          dataKind="color-swatch-picker"
          style={style}
        >
          {children}
        </Grid>
      ) : (
        <Row
          id={id}
          role="listbox"
          ariaLabel={ariaLabel}
          gapPx={8}
          wrap
          align="center"
          className={className}
          dataKind="color-swatch-picker"
          style={style}
        >
          {children}
        </Row>
      )}
    </SwatchPickerContext.Provider>
  );
}

export interface ColorSwatchPickerItemProps {
  readonly color: ColorInput;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function ColorSwatchPickerItem({
  color: rawColor,
  isDisabled = false,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: ColorSwatchPickerItemProps): React.ReactElement {
  const ctx = React.useContext(SwatchPickerContext);
  const model = React.useMemo(() => parseColor(rawColor), [rawColor]);
  const isSelected = ctx?.selectedHex === model.toString('hexa');
  const disabled = Boolean(isDisabled || ctx?.isDisabled);

  return (
    <SwatchItemContext.Provider value={{ color: model, isSelected }}>
      <Pressable
        role="option"
        ariaSelected={isSelected}
        ariaLabel={ariaLabel ?? model.toString('hex')}
        disabled={disabled}
        className={className}
        dataKind="color-swatch-picker-item"
        onActivate={() => {
          if (!disabled) ctx?.select(model);
        }}
        style={composeStyles(
          {
            layout: {
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: insets(2),
            },
            material: new SolidMaterial(transparentColor),
            corners: corners(ctx?.variant === 'circle' ? 999 : 8, 'round'),
            border: isSelected
              ? { width: 2, style: 'solid', color: colorToken('focusRing') }
              : { width: 2, style: 'solid', color: transparentColor },
            opacity: disabled ? 0.4 : 1,
            cursor: disabled ? 'default' : 'pointer',
          },
          style,
        )}
      >
        {children ?? <ColorSwatchPickerSwatch />}
      </Pressable>
    </SwatchItemContext.Provider>
  );
}

export function ColorSwatchPickerSwatch({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const picker = React.useContext(SwatchPickerContext);
  const item = React.useContext(SwatchItemContext);
  return (
    <ColorSwatch
      color={item?.color ?? '#3B82F6'}
      shape={picker?.variant ?? 'circle'}
      size={picker?.size ?? 'md'}
      className={className}
      style={style}
    />
  );
}

export function ColorSwatchPickerIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement | null {
  const item = React.useContext(SwatchItemContext);
  if (!item?.isSelected) return null;
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles(
        {
          layout: {
            position: 'absolute',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          typography: { color: rgba(255, 255, 255, 1) },
          pointerEvents: 'none',
        },
        style,
      )}
    >
      {children ?? <KgxIcon name="check" size={12} strokeWidth={2.2} />}
    </Box>
  );
}

export const ColorSwatchPicker = Object.assign(ColorSwatchPickerRoot, {
  Item: ColorSwatchPickerItem,
  Swatch: ColorSwatchPickerSwatch,
  Indicator: ColorSwatchPickerIndicator,
});
