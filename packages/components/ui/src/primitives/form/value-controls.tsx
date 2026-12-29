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
import { Box, Pressable, Row, Text, TextInput } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Button } from '../kit/button.js';
import { useControllable } from '../kit/controllable.js';
import { useSay } from '../provider/language.js';

export interface ValueStepperProps {
  readonly id?: string;
  readonly label?: React.ReactNode;
  readonly value?: number;
  readonly defaultValue?: number;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly showValue?: boolean;
  readonly disabled?: boolean;
  readonly onChange?: (value: number) => void;
  readonly onIncrement?: () => void;
  readonly onDecrement?: () => void;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

/** Native-style labeled value stepper pairing a descriptor with a compact segmented `[- | +]` pill. */
export function ValueStepper({
  id,
  label,
  value: controlled,
  defaultValue = 0,
  min = -Infinity,
  max = Infinity,
  step = 1,
  showValue = true,
  disabled = false,
  onChange,
  onIncrement,
  onDecrement,
  className,
  style,
}: ValueStepperProps): React.ReactElement {
  const t = useSay();
  const [val, setVal] = useControllable(controlled, defaultValue, onChange);
  const canDec = !disabled && val - step >= min - 1e-9;
  const canInc = !disabled && val + step <= max + 1e-9;

  const decrement = () => {
    if (!canDec) return;
    const next = Math.max(min, Number((val - step).toFixed(6)));
    setVal(next);
    onDecrement?.();
  };

  const increment = () => {
    if (!canInc) return;
    const next = Math.min(max, Number((val + step).toFixed(6)));
    setVal(next);
    onIncrement?.();
  };

  return (
    <Row
      id={id}
      align="center"
      justify="between"
      gapPx={12}
      className={className}
      dataKind="value-stepper"
      style={composeStyles({ layout: { width: pct(100) }, opacity: disabled ? 0.5 : 1 }, style)}
    >
      <Row align="center" gapPx={8} style={{ layout: { minWidth: px(0) } }}>
        {label !== undefined &&
          (typeof label === 'string' || typeof label === 'number' ? (
            <Text size={13.5} weight={500} tone="primary">
              {label}
            </Text>
          ) : (
            label
          ))}
        {showValue && (
          <Text mono size={13} weight={600} tone="secondary">
            {val}
          </Text>
        )}
      </Row>
      <Row
        role="group"
        ariaLabel={typeof label === 'string' ? label : t('Stepper controls')}
        align="center"
        gapPx={0}
        style={{
          layout: { overflow: 'hidden', flexShrink: 0 },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(8, 'superellipse'),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        }}
      >
        <Pressable
          ariaLabel={t('Decrement')}
          disabled={!canDec}
          onActivate={decrement}
          style={{
            layout: {
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(34),
              height: px(28),
            },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: { color: colorToken('textPrimary') },
            opacity: canDec ? 1 : 0.35,
            cursor: canDec ? 'pointer' : 'default',
            states: canDec
              ? { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } }
              : undefined,
          }}
        >
          <KgxIcon name="minus" size={14} />
        </Pressable>
        <Box
          ariaHidden
          style={{
            layout: { width: px(1), height: px(16), flexShrink: 0 },
            material: new SolidMaterial(colorToken('borderSubtle')),
          }}
        />
        <Pressable
          ariaLabel={t('Increment')}
          disabled={!canInc}
          onActivate={increment}
          style={{
            layout: {
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(34),
              height: px(28),
            },
            material: new SolidMaterial(transparentColor),
            border: { width: 0, style: 'none', color: transparentColor },
            typography: { color: colorToken('textPrimary') },
            opacity: canInc ? 1 : 0.35,
            cursor: canInc ? 'pointer' : 'default',
            states: canInc
              ? { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } }
              : undefined,
          }}
        >
          <KgxIcon name="plus" size={14} />
        </Pressable>
      </Row>
    </Row>
  );
}

export interface TextFieldLinkProps {
  readonly id?: string;
  readonly label?: React.ReactNode;
  readonly prompt?: string;
  readonly defaultValue?: string;
  readonly onSubmit?: (value: string) => void;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

/** Compact button link that reveals an inline text prompt and commits the entered value. */
export function TextFieldLink({
  id,
  label: ownLabel,
  prompt: ownPrompt,
  defaultValue = '',
  onSubmit,
  disabled = false,
  className,
  style,
}: TextFieldLinkProps): React.ReactElement {
  const t = useSay();
  const label = ownLabel ?? t('Add Note…');
  const prompt = ownPrompt ?? t('Enter text…');
  const { theme } = useKgxUi();
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(defaultValue);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed) onSubmit?.(trimmed);
    setEditing(false);
  };

  if (!editing) {
    return (
      <Button
        id={id}
        size="sm"
        variant="outline"
        disabled={disabled}
        icon={<KgxIcon name="pencil" size={13} />}
        onPress={() => setEditing(true)}
        className={className}
        style={style}
      >
        {label}
      </Button>
    );
  }

  return (
    <Row
      id={id}
      align="center"
      gapPx={6}
      className={className}
      dataKind="text-field-link"
      style={composeStyles({ layout: { width: pct(100) } }, style)}
    >
      <TextInput
        value={draft}
        placeholder={prompt}
        autoFocus
        ariaLabel={prompt}
        onChange={setDraft}
        onSubmit={commit}
        style={{
          layout: { flexGrow: 1, minWidth: px(0), padding: insets(6, 10) },
          material: new SolidMaterial(colorToken('surface')),
          corners: corners(theme.palette.radii.field),
          border: { width: 1, style: 'solid', color: colorToken('focusRing') },
          typography: { size: 13 },
        }}
      />
      <Button size="sm" variant="primary" onPress={commit}>
        {t('Done')}
      </Button>
      <Button size="sm" variant="ghost" onPress={() => setEditing(false)}>
        {t('Cancel')}
      </Button>
    </Row>
  );
}
