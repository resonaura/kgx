/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  px,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { Box, Pressable, Row, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { useControllable } from '../../kit/controllable.js';
import { useSay } from '../../provider/language.js';

interface EmojiReactionCtx {
  readonly size: ControlSize;
  readonly isSelected: boolean;
  readonly isDisabled: boolean;
}

const EmojiReactionContext = React.createContext<EmojiReactionCtx>({
  size: 'md',
  isSelected: false,
  isDisabled: false,
});

export interface EmojiReactionButtonProps {
  readonly id?: string;
  readonly size?: ControlSize;
  readonly isSelected?: boolean;
  readonly defaultSelected?: boolean;
  readonly onChange?: (selected: boolean) => void;
  readonly isReadOnly?: boolean;
  readonly isDisabled?: boolean;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function EmojiReactionButtonRoot({
  id,
  size = 'md',
  isSelected: controlledSelected,
  defaultSelected = false,
  onChange,
  isReadOnly = false,
  isDisabled = false,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: EmojiReactionButtonProps): React.ReactElement {
  const [selected, setSelected] = useControllable(controlledSelected, defaultSelected, onChange);
  const h = size === 'lg' ? 32 : size === 'sm' ? 24 : 28;
  const padX = size === 'lg' ? 10 : size === 'sm' ? 6 : 8;

  return (
    <EmojiReactionContext.Provider value={{ size, isSelected: selected, isDisabled }}>
      <Pressable
        id={id}
        ariaPressed={selected}
        ariaLabel={ariaLabel}
        disabled={isDisabled}
        className={className}
        dataKind="emoji-reaction-button"
        dataAttrs={{ selected: selected ? 'true' : undefined }}
        onActivate={() => {
          if (!isDisabled && !isReadOnly) setSelected(!selected);
        }}
        style={composeStyles(
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(5),
              height: px(h),
              padding: insets(0, padX),
            },
            material: new SolidMaterial(
              selected
                ? mixColor(colorToken('surface'), colorToken('accent'), 0.16)
                : colorToken('surfaceSecondary'),
            ),
            corners: corners(999, 'round'),
            border: {
              width: 1,
              style: 'solid',
              color: selected ? colorToken('accent') : colorToken('border'),
            },
            opacity: isDisabled ? 0.45 : 1,
            cursor: isDisabled || isReadOnly ? 'default' : 'pointer',
            selectNone: true,
          },
          style,
        )}
      >
        {children}
      </Pressable>
    </EmojiReactionContext.Provider>
  );
}

export function EmojiReactionButtonEmoji({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(EmojiReactionContext);
  const size = ctx.size === 'lg' ? 16 : ctx.size === 'sm' ? 12 : 14;
  return (
    <Text size={size} className={className} style={style}>
      {children}
    </Text>
  );
}

export function EmojiReactionButtonCount({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(EmojiReactionContext);
  const size = ctx.size === 'lg' ? 13 : ctx.size === 'sm' ? 11 : 12;
  return (
    <Text
      mono
      size={size}
      weight={ctx.isSelected ? 600 : 500}
      tone={ctx.isSelected ? 'accent' : 'secondary'}
      className={className}
      style={style}
    >
      {children}
    </Text>
  );
}

export const EmojiReactionButton = Object.assign(EmojiReactionButtonRoot, {
  Emoji: EmojiReactionButtonEmoji,
  Count: EmojiReactionButtonCount,
});

export interface NumberStepperProps {
  readonly id?: string;
  readonly value?: number;
  readonly defaultValue?: number;
  readonly minValue?: number;
  readonly maxValue?: number;
  readonly step?: number;
  readonly size?: ControlSize;
  readonly formatOptions?: Intl.NumberFormatOptions;
  readonly isDisabled?: boolean;
  readonly onChange?: (value: number) => void;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

interface NumberStepperCtx {
  readonly value: number;
  readonly minValue: number;
  readonly maxValue: number;
  readonly step: number;
  readonly size: ControlSize;
  readonly isDisabled: boolean;
  readonly formatted: string;
  readonly stepBy: (dir: 1 | -1) => void;
}

const NumberStepperContext = React.createContext<NumberStepperCtx | null>(null);

function NumberStepperRoot({
  id,
  value: controlledValue,
  defaultValue = 0,
  minValue = -Infinity,
  maxValue = Infinity,
  step = 1,
  size = 'md',
  formatOptions,
  isDisabled = false,
  onChange,
  'aria-label': ownAriaLabel,
  className,
  style,
  children,
}: NumberStepperProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Number stepper');
  const [value, setValue] = useControllable(controlledValue, defaultValue, onChange);
  const places = (String(step).split('.')[1] ?? '').length;
  const stepBy = React.useCallback(
    (dir: 1 | -1) => {
      if (isDisabled) return;
      const next = Math.max(
        minValue,
        Math.min(maxValue, Number((value + dir * step).toFixed(places))),
      );
      if (next !== value) setValue(next);
    },
    [isDisabled, maxValue, minValue, places, setValue, step, value],
  );
  const formatted = React.useMemo(() => {
    if (!formatOptions) return String(value);
    try {
      return new Intl.NumberFormat(undefined, formatOptions).format(value);
    } catch {
      return String(value);
    }
  }, [formatOptions, value]);

  return (
    <NumberStepperContext.Provider
      value={{ value, minValue, maxValue, step, size, isDisabled, formatted, stepBy }}
    >
      <Row
        id={id}
        role="group"
        ariaLabel={ariaLabel}
        align="center"
        justify="between"
        gapPx={10}
        className={className}
        dataKind="number-stepper"
        style={style}
      >
        {children ?? (
          <NumberStepperGroup>
            <NumberStepperDecrementButton />
            <NumberStepperValue />
            <NumberStepperIncrementButton />
          </NumberStepperGroup>
        )}
      </Row>
    </NumberStepperContext.Provider>
  );
}

export function NumberStepperGroup({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      align="center"
      gapPx={8}
      className={className}
      dataKind="number-stepper-group"
      style={composeStyles(
        {
          layout: { padding: insets(2, 4) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(999, 'round'),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function NumberStepperValue({
  format,
  className,
  style,
  children,
}: {
  readonly format?: (value: number) => React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(NumberStepperContext);
  const fontSize = ctx?.size === 'lg' ? 15 : ctx?.size === 'sm' ? 12.5 : 13.5;
  return (
    <Text
      mono
      size={fontSize}
      weight={600}
      tone="primary"
      className={className}
      style={composeStyles(
        { layout: { minWidth: px(28) }, typography: { align: 'center' } },
        style,
      )}
    >
      {children ?? (ctx ? (format ? format(ctx.value) : ctx.formatted) : '0')}
    </Text>
  );
}

function StepperBtn({
  dir,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: {
  readonly dir: 1 | -1;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const t = useSay();
  const ctx = React.useContext(NumberStepperContext);
  const atBound = ctx
    ? dir === -1
      ? ctx.value <= ctx.minValue
      : ctx.value >= ctx.maxValue
    : false;
  const disabled = Boolean(ctx?.isDisabled || atBound);
  const dim = ctx?.size === 'lg' ? 30 : ctx?.size === 'sm' ? 22 : 26;
  return (
    <Pressable
      ariaLabel={ariaLabel ?? (dir === -1 ? t('Decrease') : t('Increase'))}
      disabled={disabled}
      className={className}
      onActivate={() => {
        if (!disabled) ctx?.stepBy(dir);
      }}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(dim),
            height: px(dim),
          },
          material: new SolidMaterial(colorToken('card')),
          corners: corners(999, 'round'),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          typography: { size: 14, weight: 600, color: colorToken('textPrimary') },
          opacity: disabled ? 0.38 : 1,
          cursor: disabled ? 'default' : 'pointer',
        },
        style,
      )}
    >
      <Box ariaHidden style={{ pointerEvents: 'none' }}>
        {children ?? <KgxIcon name={dir === -1 ? 'minus' : 'plus'} size={14} />}
      </Box>
    </Pressable>
  );
}

export function NumberStepperDecrementButton(props: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <StepperBtn {...props} dir={-1} />;
}

export function NumberStepperIncrementButton(props: {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <StepperBtn {...props} dir={1} />;
}

export const NumberStepper = Object.assign(NumberStepperRoot, {
  Group: NumberStepperGroup,
  Value: NumberStepperValue,
  DecrementButton: NumberStepperDecrementButton,
  IncrementButton: NumberStepperIncrementButton,
});
