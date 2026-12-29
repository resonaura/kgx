/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Row, Stack, Text } from '../../elements.js';
import { useControllable } from '../../kit/controllable.js';
import { KgxSwitch } from '../../kit/switch.js';
import { Slider, SliderFill, SliderOutput, SliderThumb, SliderTrack } from '../../form/slider.js';
import { useSay } from '../../provider/language.js';

export type CellVariant = 'default' | 'secondary' | 'tertiary';

export function cellMaterial(variant: CellVariant) {
  return new SolidMaterial(
    variant === 'secondary'
      ? colorToken('surfaceSecondary')
      : variant === 'tertiary'
        ? colorToken('surfaceElevated')
        : colorToken('card'),
  );
}

interface CellSwitchCtx {
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
  readonly variant: CellVariant;
  readonly toggle: () => void;
}

const CellSwitchContext = React.createContext<CellSwitchCtx | null>(null);

export interface CellSwitchProps {
  readonly id?: string;
  readonly isSelected?: boolean;
  readonly defaultSelected?: boolean;
  readonly onChange?: (selected: boolean) => void;
  readonly isDisabled?: boolean;
  readonly variant?: CellVariant;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function CellSwitchRoot({
  id,
  isSelected: controlled,
  defaultSelected = false,
  onChange,
  isDisabled = false,
  variant = 'default',
  className,
  style,
  children,
}: CellSwitchProps): React.ReactElement {
  const { theme } = useKgxUi();
  const [selected, setSelected] = useControllable(controlled, defaultSelected, onChange);
  const toggle = () => {
    if (!isDisabled) setSelected(!selected);
  };
  return (
    <CellSwitchContext.Provider value={{ isSelected: selected, isDisabled, variant, toggle }}>
      <Box
        id={id}
        className={className}
        dataKind="cell-switch"
        style={composeStyles(
          {
            layout: { width: pct(100), padding: insets(10, 14) },
            material: cellMaterial(variant),
            corners: corners(theme.palette.radii.card),
            border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            opacity: isDisabled ? 0.5 : 1,
          },
          style,
        )}
      >
        {children}
      </Box>
    </CellSwitchContext.Provider>
  );
}

export function CellSwitchTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(CellSwitchContext);
  return (
    <Box
      disabled={ctx?.isDisabled}
      className={className}
      onPress={() => ctx?.toggle()}
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'between',
            gap: px(12),
            width: pct(100),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: ctx?.isDisabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function CellLabel({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={13.5} weight={500} tone="primary" className={className} style={style}>
      {children}
    </Text>
  );
}

export function CellSwitchControl(): React.ReactElement {
  const ctx = React.useContext(CellSwitchContext);
  return (
    <Box stopPropagation>
      <KgxSwitch
        isSelected={ctx?.isSelected}
        isDisabled={ctx?.isDisabled}
        onChange={() => ctx?.toggle()}
      />
    </Box>
  );
}

export const CellSwitch = Object.assign(CellSwitchRoot, {
  Trigger: CellSwitchTrigger,
  Label: CellLabel,
  Control: CellSwitchControl,
});

export interface CellSliderProps {
  readonly id?: string;
  readonly value?: number;
  readonly defaultValue?: number;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly step?: number;
  readonly onChange?: (value: number) => void;
  readonly onChangeEnd?: (value: number) => void;
  readonly isDisabled?: boolean;
  readonly variant?: CellVariant;
  readonly formatOptions?: Intl.NumberFormatOptions;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function CellSliderRoot({
  id,
  value,
  defaultValue = 50,
  minValue = 0,
  maxValue = 100,
  step = 1,
  onChange,
  onChangeEnd,
  isDisabled = false,
  variant = 'default',
  formatOptions,
  className,
  style,
  children,
}: CellSliderProps): React.ReactElement {
  const t = useSay();
  const { theme } = useKgxUi();
  return (
    <Box
      id={id}
      className={className}
      dataKind="cell-slider"
      style={composeStyles(
        {
          layout: { width: pct(100), padding: insets(10, 14) },
          material: cellMaterial(variant),
          corners: corners(theme.palette.radii.card),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        },
        style,
      )}
    >
      <Slider
        value={value}
        defaultValue={defaultValue}
        minValue={minValue}
        maxValue={maxValue}
        step={step}
        isDisabled={isDisabled}
        formatOptions={formatOptions}
        onChange={(v) => {
          if (typeof v === 'number') onChange?.(v);
        }}
        onChangeEnd={(v) => {
          if (typeof v === 'number') onChangeEnd?.(v);
        }}
      >
        {children ?? (
          <Stack gapPx={8}>
            <Row justify="between" align="center">
              <CellLabel>{t('Value')}</CellLabel>
              <SliderOutput />
            </Row>
            <SliderTrack>
              <SliderFill />
              <SliderThumb />
            </SliderTrack>
          </Stack>
        )}
      </Slider>
    </Box>
  );
}

export const CellSlider = Object.assign(CellSliderRoot, {
  Track: SliderTrack,
  Fill: SliderFill,
  Thumb: SliderThumb,
  Label: CellLabel,
  Output: SliderOutput,
});
