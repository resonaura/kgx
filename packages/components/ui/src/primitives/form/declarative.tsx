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
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import type { IconSource } from '../icons/types.js';
import { Checkbox as KitCheckbox } from '../kit/checkbox.js';
import { ToggleButton } from '../kit/button/toggle.js';
import { KgxSwitch } from '../kit/switch.js';
import { SegmentedControl } from '../kit/segments.js';
import { Select as KitSelect } from '../kit/select.js';
import { useControllable } from '../kit/controllable.js';
import { RadioGroup } from './radio.js';
import { KgxTextArea } from '../feedback.js';
import { normalizeSystemIcon, useFormStyle } from '../layout/style-context.js';

export type ToggleStyle = 'switch' | 'checkbox' | 'button';

/** Binary toggle supporting `'switch'`, `'checkbox'`, and `'button'` presentations via existing KGX controls. */
export function Toggle({
  id,
  label,
  isOn: controlled,
  defaultOn = false,
  onChange,
  onIsOnChange,
  toggleStyle = 'switch',
  isDisabled = false,
  icon,
  className,
  style,
}: {
  readonly id?: string;
  readonly label?: React.ReactNode;
  readonly isOn?: boolean;
  readonly defaultOn?: boolean;
  readonly onChange?: (isOn: boolean) => void;
  readonly onIsOnChange?: (isOn: boolean) => void;
  readonly toggleStyle?: ToggleStyle;
  readonly isDisabled?: boolean;
  readonly icon?: IconSource;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const emit = React.useCallback(
    (next: boolean) => {
      onChange?.(next);
      onIsOnChange?.(next);
    },
    [onChange, onIsOnChange],
  );
  const [checked, setChecked] = useControllable(controlled, defaultOn, emit);

  if (toggleStyle === 'checkbox') {
    return (
      <KitCheckbox
        id={id}
        checked={checked}
        disabled={isDisabled}
        label={label}
        onChange={setChecked}
        className={className}
        style={style}
      />
    );
  }
  if (toggleStyle === 'button') {
    return (
      <ToggleButton
        id={id}
        isSelected={checked}
        isDisabled={isDisabled}
        onChange={setChecked}
        className={className}
        style={style}
      >
        <Row gapPx={6} align="center">
          {icon !== undefined && <KgxIcon icon={normalizeSystemIcon(icon)} size={14} />}
          {label !== undefined && <Text size={13}>{label}</Text>}
        </Row>
      </ToggleButton>
    );
  }
  return (
    <Row align="center" justify="between" gapPx={10} className={className} style={style}>
      {label !== undefined &&
        (typeof label === 'string' || typeof label === 'number' ? (
          <Text size={13.5} tone={isDisabled ? 'muted' : 'primary'}>
            {label}
          </Text>
        ) : (
          label
        ))}
      <KgxSwitch id={id} checked={checked} disabled={isDisabled} onChange={setChecked} />
    </Row>
  );
}

export interface PickerOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly disabled?: boolean;
}

export type PickerStyle = 'menu' | 'segmented' | 'radioGroup' | 'inline' | 'wheel';

/** Multi-style value picker delegating cleanly to `Select`, `SegmentedControl`, `RadioGroup`, or scroll wheel. */
export function Picker<T extends string = string>({
  id,
  label,
  options,
  selection: controlled,
  defaultSelection,
  onChange,
  onSelectionChange,
  pickerStyle = 'menu',
  disabled = false,
  className,
  style,
}: {
  readonly id?: string;
  readonly label?: string;
  readonly options: readonly PickerOption<T>[];
  readonly selection?: T;
  readonly defaultSelection?: T;
  readonly onChange?: (value: T) => void;
  readonly onSelectionChange?: (value: T) => void;
  readonly pickerStyle?: PickerStyle;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const formStyle = useFormStyle();
  const emit = React.useCallback(
    (next: T) => {
      onChange?.(next);
      onSelectionChange?.(next);
    },
    [onChange, onSelectionChange],
  );
  const initial = defaultSelection ?? options[0]?.value ?? ('' as T);
  const [val, setVal] = useControllable<T>(controlled, initial, emit);

  const renderControl = () => {
    if (pickerStyle === 'wheel') {
      const activeIdx = Math.max(
        0,
        options.findIndex((o) => o.value === val),
      );
      const visible = [-2, -1, 0, 1, 2];
      return (
        <Box
          id={id}
          role="listbox"
          ariaLabel={label ?? 'Wheel picker'}
          className={className}
          dataKind="picker-wheel"
          style={composeStyles(
            {
              layout: { width: pct(100), padding: insets(6, 8), overflow: 'hidden' },
              material: new SolidMaterial(colorToken('surfaceSecondary')),
              corners: corners(theme.palette.radii.card, 'superellipse', 1.2),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
              opacity: disabled ? 0.5 : 1,
            },
            style,
          )}
        >
          <Stack gapPx={2} style={{ layout: { width: pct(100) } }}>
            {visible.map((offset) => {
              const idx = activeIdx + offset;
              const opt = options[idx];
              const isCenter = offset === 0;
              const dist = Math.abs(offset);
              if (!opt) {
                return (
                  <Box
                    key={`empty-${offset}`}
                    ariaHidden
                    style={{ layout: { width: pct(100), height: px(28) } }}
                  />
                );
              }
              const optDisabled = disabled || Boolean(opt.disabled);
              return (
                <Pressable
                  key={opt.value}
                  role="option"
                  ariaSelected={isCenter}
                  disabled={optDisabled}
                  onActivate={() => !optDisabled && setVal(opt.value)}
                  style={{
                    layout: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: pct(100),
                      height: px(isCenter ? 32 : 28),
                      padding: insets(0, 10),
                    },
                    material: new SolidMaterial(
                      isCenter ? colorToken('selectionHighlight') : transparentColor,
                    ),
                    corners: corners(8),
                    border: { width: 0, style: 'none', color: transparentColor },
                    opacity: dist === 0 ? 1 : dist === 1 ? 0.62 : 0.3,
                    cursor: optDisabled ? 'default' : 'pointer',
                    transitionMs: 120,
                  }}
                >
                  <Text
                    size={isCenter ? 14 : 13}
                    weight={isCenter ? 600 : 400}
                    tone={isCenter ? 'primary' : 'secondary'}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </Stack>
        </Box>
      );
    }
    if (pickerStyle === 'segmented') {
      return (
        <SegmentedControl<T>
          id={id}
          aria-label={label}
          value={val}
          onChange={setVal}
          items={options.map((o) => ({
            value: o.value,
            label: o.label,
            disabled: disabled || o.disabled,
          }))}
          className={className}
          style={style}
        />
      );
    }
    if (pickerStyle === 'radioGroup' || pickerStyle === 'inline') {
      return (
        <RadioGroup<T>
          id={id}
          aria-label={label}
          value={val}
          isDisabled={disabled}
          orientation={pickerStyle === 'inline' ? 'horizontal' : 'vertical'}
          items={options.map((o) => ({ value: o.value, label: o.label, disabled: o.disabled }))}
          onChange={setVal}
          className={className}
          style={style}
        />
      );
    }
    return (
      <KitSelect<T>
        id={id}
        aria-label={label}
        value={val}
        disabled={disabled}
        items={options.map((o) => ({ value: o.value, label: o.label, disabled: o.disabled }))}
        onChange={setVal}
        className={className}
        style={style}
      />
    );
  };

  if (!label || pickerStyle === 'segmented') return renderControl();

  if (pickerStyle === 'menu' && (formStyle === 'grouped' || formStyle === 'columns')) {
    return (
      <Row align="center" justify="between" gapPx={12} style={{ layout: { width: pct(100) } }}>
        <Text size={13.5} weight={500} tone={disabled ? 'muted' : 'primary'}>
          {label}
        </Text>
        <Box style={{ layout: { minWidth: px(140) } }}>{renderControl()}</Box>
      </Row>
    );
  }

  return (
    <Stack gapPx={6}>
      <Text size={12.5} weight={600} tone="muted">
        {label}
      </Text>
      {renderControl()}
    </Stack>
  );
}

/** Password input with native cross-renderer masking, autofill semantics, and reveal toggle. */
export function SecureField({
  id,
  name,
  value: controlled,
  defaultValue = '',
  placeholder = 'Password',
  autoComplete = 'current-password',
  autoFocus,
  readOnly,
  maxLength,
  onChange,
  onSubmit,
  disabled = false,
  'aria-label': ariaLabel = 'Password',
  className,
  style,
}: {
  readonly id?: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  readonly autoComplete?: string;
  readonly autoFocus?: boolean;
  readonly readOnly?: boolean;
  readonly maxLength?: number;
  readonly onChange?: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly disabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const [val, setVal] = useControllable(controlled, defaultValue, onChange);
  const [revealed, setRevealed] = React.useState(false);
  const [focused, setFocused] = React.useState(false);

  return (
    <Row
      align="center"
      gapPx={6}
      className={className}
      dataKind="secure-field"
      dataAttrs={{
        revealed: revealed ? 'true' : undefined,
        focused: focused ? 'true' : undefined,
      }}
      style={composeStyles(
        {
          layout: { width: pct(100), padding: insets(2, 8) },
          material: new SolidMaterial(colorToken('surface')),
          corners: corners(theme.palette.radii.field),
          border: {
            width: 1,
            style: 'solid',
            color: focused ? colorToken('focusRing') : colorToken('border'),
          },
          opacity: disabled ? 0.55 : 1,
          transitionMs: 120,
        },
        style,
      )}
    >
      <TextInput
        id={id}
        name={name}
        inputType={revealed ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        autoFocus={autoFocus}
        readOnly={readOnly}
        maxLength={maxLength}
        value={val}
        placeholder={placeholder}
        disabled={disabled}
        ariaLabel={ariaLabel}
        onChange={setVal}
        onSubmit={onSubmit}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          layout: {
            flexGrow: 1,
            minWidth: px(0),
            width: pct(100),
            minHeight: px(32),
            padding: insets(6, 4),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: {
            size: 13.5,
            color: colorToken('textPrimary'),
          },
        }}
      />
      <Pressable
        ariaLabel={revealed ? 'Hide password' : 'Show password'}
        disabled={disabled}
        onActivate={() => setRevealed((r) => !r)}
        style={{
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(26),
            height: px(26),
            flexShrink: 0,
          },
          material: new SolidMaterial(transparentColor),
          corners: corners(6),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { color: colorToken('textMuted') },
          cursor: disabled ? 'default' : 'pointer',
          states: disabled
            ? undefined
            : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
          transitionMs: 120,
        }}
      >
        <KgxIcon name={revealed ? 'eye-off' : 'eye'} size={15} />
      </Pressable>
    </Row>
  );
}

/** Styled multiline editor backed by `KgxTextArea`. */
export function TextEditor({
  id,
  value: controlled,
  defaultValue = '',
  placeholder,
  rows = 5,
  disabled = false,
  onChange,
  'aria-label': ariaLabel = 'Text editor',
  className,
  style,
}: {
  readonly id?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  readonly rows?: number;
  readonly disabled?: boolean;
  readonly onChange?: (value: string) => void;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const [val, setVal] = useControllable(controlled, defaultValue, onChange);
  return (
    <KgxTextArea
      id={id}
      value={val}
      placeholder={placeholder}
      rows={rows}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={setVal}
      className={className}
      style={style}
    />
  );
}
