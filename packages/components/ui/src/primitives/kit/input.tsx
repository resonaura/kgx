/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, transparentColor } from '@kgx/ir';
import { SolidMaterial } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import type { HostKeyEvent, HostTextInputProps } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import {
  CONTROL_SIZES,
  createGlassSurfaceMaterial,
  type ControlSize,
} from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, TextInput } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { GlassRim } from '../glass-rim.js';
import { GlassWithinContext, useControlSize, useControllable } from './controllable.js';
import { designField } from '../../design/field.js';
import { DecorationLayer } from '../../design/layer.js';
import { useFieldContext } from '../form/context.js';
import { useSay } from '../provider/language.js';

export interface InputProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly type?: HostTextInputProps['inputType'];
  readonly placeholder?: string;
  readonly icon?: React.ReactNode;
  readonly trailing?: React.ReactNode;
  readonly clearable?: boolean;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly autoFocus?: boolean;
  readonly maxLength?: number;
  readonly minLength?: number;
  readonly pattern?: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number | 'any';
  readonly autoComplete?: string;
  readonly autoCapitalize?: HostTextInputProps['autoCapitalize'];
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly spellCheck?: boolean;
  readonly size?: ControlSize;
  readonly role?: string;
  readonly 'aria-label'?: string;
  readonly 'aria-expanded'?: boolean;
  readonly 'aria-controls'?: string;
  readonly 'aria-activedescendant'?: string;
  readonly 'aria-autocomplete'?: 'none' | 'inline' | 'list' | 'both';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onChange?: (value: string) => void;
  readonly onValueChange?: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly onFocus?: () => void;
  readonly onBlur?: () => void;
  readonly onKeyDown?: (event: HostKeyEvent) => void;
}

export function Input({
  id,
  name,
  value: controlled,
  defaultValue = '',
  type = 'text',
  placeholder,
  icon,
  trailing,
  clearable,
  disabled = false,
  readOnly = false,
  required = false,
  autoFocus = false,
  maxLength,
  pattern,
  min,
  max,
  step,
  autoComplete,
  autoCapitalize,
  fullWidth,
  variant: _variant,
  spellCheck,
  size: explicitSize,
  role,
  'aria-label': ariaLabel,
  'aria-expanded': ariaExpanded,
  'aria-controls': ariaControls,
  'aria-activedescendant': ariaActiveDescendant,
  'aria-autocomplete': ariaAutoComplete,
  className,
  style,
  onChange,
  onValueChange,
  onSubmit,
  onFocus,
  onBlur,
  onKeyDown,
}: InputProps): React.ReactElement {
  const t = useSay();
  const ctx = useKgxUi();
  const field = useFieldContext();
  const within = React.useContext(GlassWithinContext);
  const size = useControlSize(explicitSize, 'lg');
  const dim = CONTROL_SIZES[size];
  const effDisabled = disabled || Boolean(field?.isDisabled);
  const effReadOnly = readOnly || Boolean(field?.isReadOnly);
  const effRequired = required || Boolean(field?.isRequired);
  const effFullWidth = fullWidth ?? field?.fullWidth ?? false;
  const emit = React.useCallback(
    (next: string) => {
      field?.onValueChange?.(next);
      onChange?.(next);
      onValueChange?.(next);
    },
    [field, onChange, onValueChange],
  );
  const [value, setValue] = useControllable(controlled ?? field?.value, defaultValue, emit);
  const pointerPressedRef = React.useRef(false);
  const [focusRing, setFocusRing] = React.useState(false);

  const showClear = Boolean((clearable ?? type === 'search') && value.length > 0 && !effDisabled);
  const designed = ctx.design
    ? designField({
        design: ctx.design,
        size,
        focused: focusRing,
        disabled: Boolean(disabled),
        structure: {
          layout: {
            position: 'relative',
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(10),
            width: pct(100),
            maxWidth: effFullWidth ? undefined : px(360),
            height: px(dim.height),
            padding: insets(0, dim.padX),
            overflow: 'hidden',
          },
        },
        kitLook: {
          material: createGlassSurfaceMaterial(ctx.theme, {
            variant: within ? 'within' : 'field',
            rimPreset: 'none',
            reducedTransparency: ctx.viewport.reducedTransparency,
          }),
          corners: corners(999, 'round'),
          border: focusRing
            ? { width: 2, style: 'solid', color: colorToken('focusRing') }
            : { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
          typography: { color: disabled ? colorToken('placeholder') : colorToken('textPrimary') },
        },
        kitRim: ctx.viewport.reducedTransparency
          ? null
          : { preset: 'pill', radiusPx: Math.round(dim.height / 2), opacity: 0.52 },
      })
    : undefined;

  return (
    <Box
      className={className}
      dataKind="input-field"
      onPointerDownCapture={() => {
        pointerPressedRef.current = true;
      }}
      style={composeStyles(
        designed?.style ?? {
          layout: {
            position: 'relative',
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(10),
            width: pct(100),
            maxWidth: effFullWidth ? undefined : px(360),
            height: px(dim.height),
            padding: insets(0, dim.padX),
            overflow: 'hidden',
          },
          material: createGlassSurfaceMaterial(ctx.theme, {
            variant: within ? 'within' : 'field',
            rimPreset: 'none',
            reducedTransparency: ctx.viewport.reducedTransparency,
          }),
          corners: corners(999, 'round'),
          border: focusRing
            ? { width: 2, style: 'solid', color: colorToken('focusRing') }
            : { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
          typography: { color: disabled ? colorToken('placeholder') : colorToken('textPrimary') },
        },
        style,
      )}
    >
      {icon != null && (
        <Box
          ariaHidden
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(16),
              height: px(16),
              flexShrink: 0,
            },
            typography: { color: colorToken('placeholder') },
            opacity: disabled ? 0.5 : 0.8,
            pointerEvents: 'none',
          }}
        >
          {icon}
        </Box>
      )}
      <TextInput
        id={id ?? field?.id}
        name={name ?? field?.name}
        value={value}
        inputType={type}
        placeholder={placeholder}
        {...(designed?.placeholder ? { placeholderColor: designed.placeholder } : {})}
        disabled={effDisabled}
        readOnly={effReadOnly}
        required={effRequired}
        autoFocus={autoFocus}
        maxLength={maxLength}
        pattern={pattern}
        min={min}
        max={max}
        step={step}
        autoComplete={autoComplete}
        autoCapitalize={autoCapitalize}
        spellCheck={spellCheck}
        role={role}
        ariaLabel={ariaLabel}
        ariaInvalid={field?.isInvalid || undefined}
        ariaExpanded={ariaExpanded}
        ariaControls={ariaControls}
        ariaActiveDescendant={ariaActiveDescendant}
        ariaAutoComplete={ariaAutoComplete}
        onChange={setValue}
        onSubmit={onSubmit}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setFocusRing(!pointerPressedRef.current);
          pointerPressedRef.current = false;
          field?.onFocusChange?.(true);
          onFocus?.();
        }}
        onBlur={() => {
          setFocusRing(false);
          pointerPressedRef.current = false;
          field?.onFocusChange?.(false);
          onBlur?.();
        }}
        style={{
          layout: { flexGrow: 1, minWidth: px(0), height: pct(100), padding: insets(0) },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: {
            size: dim.fontSize,
            color: disabled ? colorToken('placeholder') : colorToken('textPrimary'),
          },
        }}
      />
      {trailing != null && trailing !== false && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              flexShrink: 0,
            },
            typography: { size: 12, color: colorToken('placeholder') },
          }}
        >
          {trailing}
        </Box>
      )}
      {showClear && (
        <Pressable
          ariaLabel={t('Clear')}
          onActivate={() => setValue('')}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(28),
              height: px(Math.min(28, dim.height)),
              margin: insets(0, -8, 0, 0),
              padding: insets(0),
              flexShrink: 0,
            },
            material: new SolidMaterial(transparentColor),
            corners: corners(999, 'round'),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: { color: colorToken('placeholder') },
            cursor: 'pointer',
            states: { pressed: { textColor: colorToken('textPrimary') } },
          }}
        >
          <KgxIcon name="danger" size={14} strokeWidth={1.75} />
        </Pressable>
      )}
      {designed ? (
        <DecorationLayer decoration={designed.decoration} />
      ) : (
        !ctx.viewport.reducedTransparency && (
          <GlassRim preset="pill" radiusPx={Math.round(dim.height / 2)} opacity={0.52} />
        )
      )}
    </Box>
  );
}

export const KgxInput = Input;

export type SearchFieldProps = Omit<InputProps, 'type'>;

export function SearchField({
  icon,
  placeholder: ownPlaceholder,
  clearable = true,
  ...rest
}: SearchFieldProps): React.ReactElement {
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Search');
  const defaultIcon = <KgxIcon name="search" size={16} strokeWidth={1.6} />;
  return (
    <Input
      type="search"
      icon={icon ?? defaultIcon}
      placeholder={placeholder}
      clearable={clearable}
      {...rest}
    />
  );
}

export const KgxSearchField = SearchField;
