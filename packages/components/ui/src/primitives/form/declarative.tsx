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
import { normalizeSystemIcon } from '../layout/style-context.js';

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

export type PickerStyle = 'menu' | 'segmented' | 'radioGroup' | 'inline';

/** Multi-style value picker delegating cleanly to `Select`, `SegmentedControl`, `RadioGroup`, or inline list. */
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

  return (
    <Stack gapPx={6}>
      <Text size={12.5} weight={600} tone="muted">
        {label}
      </Text>
      {renderControl()}
    </Stack>
  );
}

const MAX_MASK_DOTS = 64;

function SecureCaret({ reducedMotion }: { readonly reducedMotion: boolean }): React.ReactElement {
  return (
    <Box
      dataKind="secure-field-caret"
      motion={
        reducedMotion
          ? undefined
          : {
              initial: { opacity: 1 },
              animate: { opacity: [1, 1, 0, 0] },
              durationMs: 1000,
              repeat: 'Infinity',
            }
      }
      style={{
        layout: { width: px(1.5), height: px(15), flexShrink: 0 },
        material: new SolidMaterial(colorToken('accent')),
        corners: corners(1),
      }}
    />
  );
}

/** Masked password input with cross-renderer animated dots and reveal toggle powered by `IconProvider`. */
export function SecureField({
  id,
  value: controlled,
  defaultValue = '',
  placeholder = 'Password',
  onChange,
  onSubmit,
  disabled = false,
  'aria-label': ariaLabel = 'Password',
  className,
  style,
}: {
  readonly id?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  readonly onChange?: (value: string) => void;
  readonly onSubmit?: () => void;
  readonly disabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const [val, setVal] = useControllable(controlled, defaultValue, onChange);
  const [revealed, setRevealed] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const reducedMotion = viewport.reducedMotion;
  const dotCount = Math.min(val.length, MAX_MASK_DOTS);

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
          transitionMs: 140,
        },
        style,
      )}
    >
      <Box
        style={{
          layout: {
            position: 'relative',
            flexGrow: 1,
            minWidth: px(0),
            minHeight: px(32),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            overflow: 'hidden',
          },
        }}
      >
        {!revealed && (
          <Row
            align="center"
            gapPx={5.5}
            ariaHidden
            dataKind="secure-field-mask"
            style={{
              layout: { flexGrow: 1, minWidth: px(0), padding: insets(6, 4), overflow: 'hidden' },
              pointerEvents: 'none',
            }}
          >
            {dotCount === 0 ? (
              <>
                {focused && !disabled && <SecureCaret reducedMotion={reducedMotion} />}
                <Text size={13.5} tone="muted" style={{ typography: { truncate: true } }}>
                  {placeholder}
                </Text>
              </>
            ) : (
              <>
                {Array.from({ length: dotCount }, (_, i) => (
                  <Box
                    key={i}
                    dataKind="secure-field-dot"
                    motion={
                      reducedMotion
                        ? undefined
                        : {
                            initial: { opacity: 0, scale: 0.2 },
                            animate: { opacity: 1, scale: 1 },
                            durationMs: 160,
                            ease: 'easeOut',
                          }
                    }
                    style={{
                      layout: { width: px(6.5), height: px(6.5), flexShrink: 0 },
                      material: new SolidMaterial(colorToken('textPrimary')),
                      corners: corners(999, 'round'),
                    }}
                  />
                ))}
                {focused && !disabled && <SecureCaret reducedMotion={reducedMotion} />}
              </>
            )}
          </Row>
        )}
        <TextInput
          id={id}
          inputType={revealed ? 'text' : 'password'}
          value={val}
          placeholder={placeholder}
          disabled={disabled}
          ariaLabel={ariaLabel}
          onChange={setVal}
          onSubmit={onSubmit}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            layout: revealed
              ? { flexGrow: 1, minWidth: px(0), width: pct(100), padding: insets(6, 4) }
              : {
                  position: 'absolute',
                  inset: insets(0),
                  width: pct(100),
                  height: pct(100),
                  padding: insets(6, 4),
                },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: {
              size: 13.5,
              color: revealed ? colorToken('textPrimary') : transparentColor,
            },
            opacity: revealed ? 1 : 0,
            transitionMs: reducedMotion ? 0 : 140,
          }}
        />
      </Box>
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
