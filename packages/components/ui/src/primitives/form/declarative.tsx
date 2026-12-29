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
import type { ControlSize } from '../../tokens/controls.js';
import { LabeledContent } from '../layout/stacks.js';
import { useControllable, usePlatformControlSize } from '../kit/controllable.js';
import { RadioGroup } from './radio.js';
import { KgxTextArea } from '../feedback.js';
import { normalizeSystemIcon, useFormStyle } from '../layout/style-context.js';
import { PalettePickerView, WheelPickerView } from './picker-styles.js';
import { useSay } from '../provider/language.js';

export type ToggleStyle = 'switch' | 'checkbox' | 'button';

/** Binary toggle supporting `'switch'`, `'checkbox'`, and `'button'` presentations via existing KGX controls. */
export function Toggle({
  id,
  label,
  isOn: controlled,
  defaultOn = false,
  onChange,
  onIsOnChange,
  size,
  controlSize,
  description,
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
  readonly size?: ControlSize;
  readonly controlSize?: ControlSize;
  readonly description?: React.ReactNode;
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
        size={size ?? controlSize}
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
  const control = (
    <KgxSwitch
      id={id}
      size={size ?? controlSize}
      aria-label={typeof label === 'string' ? label : undefined}
      checked={checked}
      disabled={isDisabled}
      onChange={setChecked}
      className={label === undefined ? className : undefined}
      style={label === undefined ? style : undefined}
    />
  );
  if (label === undefined) return control;
  return (
    <LabeledContent
      label={
        icon === undefined ? (
          label
        ) : (
          <Row gapPx={6} align="center">
            <KgxIcon icon={normalizeSystemIcon(icon)} size={14} />
            {typeof label === 'string' ? <Text size={13}>{label}</Text> : label}
          </Row>
        )
      }
      description={description}
      className={className}
      style={style}
    >
      {control}
    </LabeledContent>
  );
}

export interface PickerOption<T extends string = string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: IconSource;
  readonly disabled?: boolean;
}

export type PickerStyle = 'menu' | 'segmented' | 'radioGroup' | 'inline' | 'wheel' | 'palette';

/** Multi-style value picker delegating cleanly to `Select`, `SegmentedControl`, `RadioGroup`, `ToggleButtonGroup`, or scroll wheel. */
export function Picker<T extends string = string>({
  id,
  label,
  options,
  selection: controlled,
  defaultSelection,
  onChange,
  onSelectionChange,
  size,
  controlSize,
  description,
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
  readonly size?: ControlSize;
  readonly controlSize?: ControlSize;
  readonly description?: React.ReactNode;
  readonly pickerStyle?: PickerStyle;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const formStyle = useFormStyle();
  const resolvedSize = usePlatformControlSize(size ?? controlSize);
  const emit = React.useCallback(
    (next: T) => {
      onChange?.(next);
      onSelectionChange?.(next);
    },
    [onChange, onSelectionChange],
  );
  const initial =
    defaultSelection ?? options.find((option) => !option.disabled)?.value ?? ('' as T);
  const [val, setVal] = useControllable<T>(controlled, initial, emit);

  const renderControl = () => {
    if (pickerStyle === 'wheel') {
      return (
        <WheelPickerView
          id={id}
          label={label}
          options={options}
          value={val}
          onChange={setVal}
          disabled={disabled}
          className={className}
          style={style}
        />
      );
    }
    if (pickerStyle === 'palette') {
      return (
        <PalettePickerView
          id={id}
          label={label}
          options={options}
          value={val}
          onChange={setVal}
          disabled={disabled}
          className={className}
          style={style}
        />
      );
    }
    if (pickerStyle === 'segmented') {
      return (
        <SegmentedControl<T>
          size={size ?? controlSize}
          id={id}
          aria-label={label}
          value={val}
          onChange={setVal}
          items={options.map((o) => ({
            value: o.value,
            label: o.label,
            icon: o.icon ? <KgxIcon icon={normalizeSystemIcon(o.icon)} size={13} /> : undefined,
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
        size={resolvedSize}
        disabled={disabled}
        items={options}
        onChange={setVal}
        className={className}
        style={style}
      />
    );
  };

  if (!label || pickerStyle === 'segmented') return renderControl();

  if (pickerStyle === 'menu' && (formStyle === 'grouped' || formStyle === 'columns')) {
    return (
      <LabeledContent label={label} description={description}>
        <Box
          style={{ layout: { minWidth: resolvedSize === 'sm' ? px(0) : px(140), flexShrink: 1 } }}
        >
          {renderControl()}
        </Box>
      </LabeledContent>
    );
  }

  return (
    <Stack gapPx={6} style={{ layout: { width: pct(100) } }}>
      <Text
        size={12.5}
        weight={600}
        tone="muted"
        style={pickerStyle === 'wheel' ? { typography: { align: 'center' } } : undefined}
      >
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
  placeholder: ownPlaceholder,
  autoComplete = 'current-password',
  autoFocus,
  readOnly,
  maxLength,
  onChange,
  onSubmit,
  disabled = false,
  'aria-label': ownAriaLabel,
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
  const t = useSay();
  const placeholder = ownPlaceholder ?? t('Password');
  const ariaLabel = ownAriaLabel ?? t('Password');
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
        ariaLabel={revealed ? t('Hide password') : t('Show password')}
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
  'aria-label': ownAriaLabel,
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
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Text editor');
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
