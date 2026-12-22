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
import type { HostKeyEvent, HostTextInputProps } from '@kgx/host';
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Row, TextArea, TextInput } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import { useFieldContext, useSurfaceVariant } from './context.js';

interface InputGroupCtx {
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly size: ControlSize;
  readonly setFocused: (focused: boolean) => void;
}

const InputGroupContext = React.createContext<InputGroupCtx | null>(null);

export interface InputGroupProps {
  readonly id?: string;
  readonly variant?: 'primary' | 'secondary';
  readonly size?: ControlSize;
  readonly fullWidth?: boolean;
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly isInvalid?: boolean;
  readonly role?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function InputGroupRoot({
  id,
  variant,
  size = 'md',
  fullWidth,
  isDisabled,
  isReadOnly,
  isInvalid,
  role = 'group',
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: InputGroupProps): React.ReactElement {
  const { theme } = useKgxUi();
  const field = useFieldContext();
  const surface = useSurfaceVariant();
  const skin = useSkin(inputContract.name, { size });
  const [focused, setFocused] = React.useState(false);

  const disabled = isDisabled ?? field?.isDisabled ?? false;
  const readOnly = isReadOnly ?? field?.isReadOnly ?? false;
  const invalid = isInvalid ?? field?.isInvalid ?? false;
  const fill = fullWidth ?? field?.fullWidth ?? false;
  const resolvedVariant =
    variant ?? field?.variant ?? (surface === 'secondary' ? 'secondary' : 'primary');
  const dim = CONTROL_SIZES[size];

  const handleFocus = React.useCallback(
    (next: boolean) => {
      setFocused(next);
      field?.onFocusChange?.(next);
    },
    [field],
  );

  const baseSurface = skin.style(
    'field',
    {
      layout: {
        display: 'flex',
        direction: 'row',
        alignItems: 'center',
        gap: px(6),
        minHeight: px(dim.height),
        padding: insets(0, 10),
        ...(fill ? { width: pct(100) } : {}),
      },
      material: new SolidMaterial(
        colorToken(resolvedVariant === 'secondary' ? 'surfaceSecondary' : 'card'),
      ),
      corners: corners(theme.palette.radii.field),
      border: {
        width: focused ? 1.5 : 1,
        style: 'solid',
        color: invalid
          ? colorToken('critical')
          : focused
            ? colorToken('focusRing')
            : colorToken('border'),
      },
      opacity: disabled ? 0.5 : 1,
      transitionMs: 140,
    },
    ['field', 'card'],
  );

  return (
    <InputGroupContext.Provider
      value={{
        isDisabled: disabled,
        isReadOnly: readOnly,
        isInvalid: invalid,
        size,
        setFocused: handleFocus,
      }}
    >
      <Row
        id={id}
        role={role}
        ariaLabel={ariaLabel}
        className={className}
        dataKind="input-group"
        style={composeStyles(baseSurface, style)}
      >
        {children}
      </Row>
    </InputGroupContext.Provider>
  );
}

export interface InputGroupAddonProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function InputGroupPrefix({
  id,
  className,
  style,
  children,
}: InputGroupAddonProps): React.ReactElement {
  return (
    <Box
      id={id}
      className={className}
      dataKind="input-group-prefix"
      style={composeStyles(
        {
          layout: { display: 'inline-flex', alignItems: 'center', flexShrink: 0 },
          typography: { size: 13, color: colorToken('textMuted') },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function InputGroupSuffix({
  id,
  className,
  style,
  children,
}: InputGroupAddonProps): React.ReactElement {
  return (
    <Box
      id={id}
      className={className}
      dataKind="input-group-suffix"
      style={composeStyles(
        {
          layout: { display: 'inline-flex', alignItems: 'center', flexShrink: 0 },
          typography: { size: 13, color: colorToken('textMuted') },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export interface InputGroupInputProps {
  readonly id?: string;
  readonly name?: string;
  readonly type?: HostTextInputProps['inputType'];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly autoFocus?: boolean;
  readonly autoComplete?: string;
  readonly maxLength?: number;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange?: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
}

export function InputGroupInput({
  id,
  name,
  type = 'text',
  value: controlledValue,
  defaultValue = '',
  placeholder,
  disabled,
  readOnly,
  required,
  autoFocus,
  autoComplete,
  maxLength,
  'aria-label': ariaLabel,
  className,
  style,
  onChange,
  onSubmit,
  onFocus,
  onBlur,
  onKeyDown,
}: InputGroupInputProps): React.ReactElement {
  const field = useFieldContext();
  const group = React.useContext(InputGroupContext);
  const [local, setLocal] = useControllable(
    controlledValue ?? field?.value,
    defaultValue,
    (next) => {
      field?.onValueChange?.(next);
      onChange?.(next);
    },
  );

  return (
    <TextInput
      id={id ?? field?.id}
      placeholderColor={colorToken('textMuted')}
      name={name ?? field?.name}
      inputType={type}
      value={local}
      placeholder={placeholder}
      disabled={disabled ?? group?.isDisabled ?? field?.isDisabled}
      readOnly={readOnly ?? group?.isReadOnly ?? field?.isReadOnly}
      required={required ?? field?.isRequired}
      autoFocus={autoFocus}
      autoComplete={autoComplete}
      maxLength={maxLength}
      ariaLabel={ariaLabel}
      ariaInvalid={group?.isInvalid ?? field?.isInvalid}
      className={className}
      style={composeStyles(
        {
          layout: {
            flexGrow: 1,
            flexShrink: 1,
            minWidth: px(0),
            width: pct(100),
            padding: insets(6, 2),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { size: 13.5, color: colorToken('textPrimary') },
        },
        style,
      )}
      onChange={setLocal}
      onSubmit={onSubmit}
      onFocus={() => {
        group?.setFocused(true);
        onFocus?.();
      }}
      onBlur={() => {
        group?.setFocused(false);
        onBlur?.();
      }}
      onKeyDown={onKeyDown}
    />
  );
}

export interface InputGroupTextAreaProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  readonly rows?: number;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange?: (value: string) => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
}

export function InputGroupTextArea({
  id,
  name,
  value: controlledValue,
  defaultValue = '',
  placeholder,
  rows = 3,
  disabled,
  readOnly,
  required,
  maxLength,
  'aria-label': ariaLabel,
  className,
  style,
  onChange,
  onFocus: _onFocus,
  onBlur: _onBlur,
}: InputGroupTextAreaProps): React.ReactElement {
  const field = useFieldContext();
  const group = React.useContext(InputGroupContext);
  const [local, setLocal] = useControllable(
    controlledValue ?? field?.value,
    defaultValue,
    (next) => {
      const bounded = maxLength !== undefined ? next.slice(0, maxLength) : next;
      field?.onValueChange?.(bounded);
      onChange?.(bounded);
    },
  );
  return (
    <TextArea
      id={id ?? field?.id}
      placeholderColor={colorToken('textMuted')}
      name={name ?? field?.name}
      value={local}
      placeholder={placeholder}
      rows={rows}
      disabled={disabled ?? group?.isDisabled ?? field?.isDisabled}
      readOnly={readOnly ?? group?.isReadOnly ?? field?.isReadOnly}
      required={required ?? field?.isRequired}
      ariaLabel={ariaLabel}
      className={className}
      style={composeStyles(
        {
          layout: {
            flexGrow: 1,
            flexShrink: 1,
            minWidth: px(0),
            width: pct(100),
            padding: insets(8, 2),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { size: 13.5, color: colorToken('textPrimary') },
        },
        style,
      )}
      onChange={setLocal}
    />
  );
}

export const InputGroup = Object.assign(InputGroupRoot, {
  Prefix: InputGroupPrefix,
  Suffix: InputGroupSuffix,
  Input: InputGroupInput,
  TextArea: InputGroupTextArea,
});
