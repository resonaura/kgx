/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  pct,
  px,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { useKgxUi } from '../../context.js';
import { Box, Grid, Pressable, Stack } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { useControllable } from '../../kit/controllable.js';
/** A narrower card would break a word or let it out, so a narrow window has fewer in a row. */
const MIN_COLUMN = 140;

export {
  InlineSelect,
  InlineSelectIndicator,
  InlineSelectPopover,
  InlineSelectTrigger,
  InlineSelectValue,
  NativeSelect,
  NativeSelectIndicator,
  NativeSelectOptGroup,
  NativeSelectOption,
  NativeSelectTrigger,
  type InlineSelectProps,
  type NativeSelectProps,
} from './inline-select.js';

interface ButtonGroupSelCtx {
  readonly mode: 'checkbox' | 'radio';
  readonly isSelected: (value: string) => boolean;
  readonly toggle: (value: string) => void;
  readonly isDisabled: boolean;
}

const ButtonGroupSelContext = React.createContext<ButtonGroupSelCtx | null>(null);
const ButtonGroupItemContext = React.createContext<{
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
  readonly mode: 'checkbox' | 'radio';
} | null>(null);

export interface CheckboxButtonGroupProps {
  readonly id?: string;
  readonly value?: readonly string[];
  readonly defaultValue?: readonly string[];
  readonly onChange?: (values: string[]) => void;
  readonly layout?: 'stack' | 'grid';
  readonly columns?: number;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function CheckboxButtonGroupRoot({
  id,
  value: controlledValue,
  defaultValue = [],
  onChange,
  layout = 'stack',
  columns = 2,
  isDisabled = false,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: CheckboxButtonGroupProps): React.ReactElement {
  const [values, setValues] = useControllable<readonly string[], string[]>(
    controlledValue,
    defaultValue,
    onChange,
  );
  const toggle = (itemVal: string) => {
    if (isDisabled) return;
    const next = values.includes(itemVal)
      ? values.filter((v) => v !== itemVal)
      : [...values, itemVal];
    setValues(next);
  };
  const body =
    layout === 'grid' ? (
      <Grid
        id={id}
        role="group"
        ariaLabel={ariaLabel}
        columns={columns}
        minColumnWidthPx={MIN_COLUMN}
        gapPx={10}
        className={className}
        dataKind="checkbox-button-group"
        style={style}
      >
        {children}
      </Grid>
    ) : (
      <Stack
        id={id}
        role="group"
        ariaLabel={ariaLabel}
        gapPx={8}
        className={className}
        dataKind="checkbox-button-group"
        style={style}
      >
        {children}
      </Stack>
    );
  return (
    <ButtonGroupSelContext.Provider
      value={{ mode: 'checkbox', isSelected: (v) => values.includes(v), toggle, isDisabled }}
    >
      {body}
    </ButtonGroupSelContext.Provider>
  );
}

export interface RadioButtonGroupProps {
  readonly id?: string;
  readonly value?: string | null;
  readonly defaultValue?: string | null;
  readonly onChange?: (value: string) => void;
  readonly layout?: 'stack' | 'grid';
  readonly columns?: number;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function RadioButtonGroupRoot({
  id,
  value: controlledValue,
  defaultValue = null,
  onChange,
  layout = 'stack',
  columns = 2,
  isDisabled = false,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: RadioButtonGroupProps): React.ReactElement {
  const [value, setValue] = useControllable<string | null, string>(
    controlledValue,
    defaultValue,
    onChange,
  );
  const body =
    layout === 'grid' ? (
      <Grid
        id={id}
        role="radiogroup"
        ariaLabel={ariaLabel}
        columns={columns}
        minColumnWidthPx={MIN_COLUMN}
        gapPx={10}
        className={className}
        dataKind="radio-button-group"
        style={style}
      >
        {children}
      </Grid>
    ) : (
      <Stack
        id={id}
        role="radiogroup"
        ariaLabel={ariaLabel}
        gapPx={8}
        className={className}
        dataKind="radio-button-group"
        style={style}
      >
        {children}
      </Stack>
    );
  return (
    <ButtonGroupSelContext.Provider
      value={{
        mode: 'radio',
        isSelected: (v) => value === v,
        toggle: (v) => {
          if (!isDisabled) setValue(v);
        },
        isDisabled,
      }}
    >
      {body}
    </ButtonGroupSelContext.Provider>
  );
}

export function SelectionButtonItem({
  value,
  isDisabled = false,
  className,
  style,
  children,
}: {
  readonly value: string;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?:
    | React.ReactNode
    | ((state: { readonly isSelected: boolean; readonly isDisabled: boolean }) => React.ReactNode);
}): React.ReactElement {
  const { theme } = useKgxUi();
  const group = React.useContext(ButtonGroupSelContext);
  const disabled = Boolean(isDisabled || group?.isDisabled);
  const isSelected = Boolean(group?.isSelected(value));
  const state = { isSelected, isDisabled: disabled };
  return (
    <ButtonGroupItemContext.Provider value={{ ...state, mode: group?.mode ?? 'checkbox' }}>
      <Pressable
        role={group?.mode === 'radio' ? 'radio' : 'checkbox'}
        ariaChecked={isSelected}
        disabled={disabled}
        className={className}
        dataKind="selection-button-item"
        dataAttrs={{ selected: isSelected ? 'true' : undefined }}
        onActivate={() => {
          if (!disabled) group?.toggle(value);
        }}
        style={composeStyles(
          {
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(12),
              width: pct(100),
              padding: insets(12, 14),
            },
            material: new SolidMaterial(
              isSelected
                ? mixColor(colorToken('card'), colorToken('accent'), 0.1)
                : colorToken('card'),
            ),
            corners: corners(theme.palette.radii.card),
            border: {
              width: isSelected ? 1.5 : 1,
              style: 'solid',
              color: isSelected ? colorToken('accent') : colorToken('border'),
            },
            opacity: disabled ? 0.45 : 1,
            cursor: disabled ? 'default' : 'pointer',
          },
          style,
        )}
      >
        {typeof children === 'function' ? children(state) : children}
      </Pressable>
    </ButtonGroupItemContext.Provider>
  );
}

export function SelectionButtonIndicator({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const item = React.useContext(ButtonGroupItemContext);
  const selected = Boolean(item?.isSelected);
  const isRadio = item?.mode === 'radio';
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(18),
            height: px(18),
            flexShrink: 0,
          },
          material: new SolidMaterial(
            selected ? colorToken('accent') : colorToken('surfaceSecondary'),
          ),
          corners: corners(isRadio ? 999 : 5),
          border: {
            width: selected ? 0 : 1.5,
            style: selected ? 'none' : 'solid',
            color: colorToken('border'),
          },
          typography: { color: colorToken('accentForeground') },
        },
        style,
      )}
    >
      {selected &&
        (children ??
          (isRadio ? (
            <Box
              style={{
                layout: { width: px(7), height: px(7) },
                material: new SolidMaterial(colorToken('accentForeground')),
                corners: corners(999, 'round'),
              }}
            />
          ) : (
            <KgxIcon name="check" size={12} strokeWidth={2.2} />
          )))}
    </Box>
  );
}

export function SelectionButtonItemContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack
      gapPx={2}
      className={className}
      style={composeStyles({ layout: { flexGrow: 1, minWidth: px(0) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function SelectionButtonItemIcon({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      className={className}
      style={composeStyles(
        { layout: { flexShrink: 0 }, typography: { color: colorToken('accent') } },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export const CheckboxButtonGroup = Object.assign(CheckboxButtonGroupRoot, {
  Item: SelectionButtonItem,
  Indicator: SelectionButtonIndicator,
  ItemContent: SelectionButtonItemContent,
  ItemIcon: SelectionButtonItemIcon,
});

export const RadioButtonGroup = Object.assign(RadioButtonGroupRoot, {
  Item: SelectionButtonItem,
  Indicator: SelectionButtonIndicator,
  ItemContent: SelectionButtonItemContent,
  ItemIcon: SelectionButtonItemIcon,
});
