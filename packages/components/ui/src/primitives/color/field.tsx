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
  type KgxColorSpace,
  type UiStyleSpec,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { inputContract } from '@kgx/contracts';
import { useSkin } from '../../design/skin.js';
import { composeStyles } from '../../styles/sheet.js';
import { CONTROL_SIZES, type ControlSize } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, Row, Stack, TextInput } from '../elements.js';
import { useControllable } from '../kit/controllable.js';
import { FieldContext, useSurfaceVariant } from '../form/context.js';
import {
  ColorModel,
  ColorPickerContext,
  formatChannelValue,
  parseColor,
  type ColorChannel,
  type ColorInput,
} from './utils.js';

interface ColorFieldCtx {
  readonly id: string;
  readonly name?: string;
  readonly text: string;
  readonly setText: (text: string) => void;
  readonly commit: () => void;
  readonly stepBy: (delta: number) => void;
  readonly focused: boolean;
  readonly setFocused: (focused: boolean) => void;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly isRequired: boolean;
  readonly fullWidth: boolean;
  readonly variant: 'primary' | 'secondary';
  readonly size: ControlSize;
}

const ColorFieldContext = React.createContext<ColorFieldCtx | null>(null);

export interface ColorFieldProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: ColorInput | null;
  readonly defaultValue?: ColorInput | null;
  readonly onChange?: (color: ColorModel | null) => void;
  readonly colorSpace?: KgxColorSpace;
  readonly channel?: ColorChannel;
  readonly isDisabled?: boolean;
  readonly isReadOnly?: boolean;
  readonly isRequired?: boolean;
  readonly isInvalid?: boolean;
  readonly fullWidth?: boolean;
  readonly variant?: 'primary' | 'secondary';
  readonly size?: ControlSize;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function formatFieldColor(color: ColorModel | null, channel?: ColorChannel): string {
  if (!color) return '';
  return channel ? formatChannelValue(color, channel) : color.toString('hex');
}

function ColorFieldRoot({
  id: explicitId,
  name,
  value: controlledValue,
  defaultValue = '#3B82F6',
  onChange,
  colorSpace,
  channel,
  isDisabled = false,
  isReadOnly = false,
  isRequired = false,
  isInvalid = false,
  fullWidth = false,
  variant,
  size = 'md',
  className,
  style,
  children,
}: ColorFieldProps): React.ReactElement {
  const autoId = React.useId();
  const id = explicitId ?? autoId;
  const surface = useSurfaceVariant();
  const picker = React.useContext(ColorPickerContext);
  const resolvedVariant = variant ?? (surface === 'secondary' ? 'secondary' : 'primary');

  const controlledModel = React.useMemo(() => {
    if (controlledValue === null) return null;
    const raw = controlledValue !== undefined ? parseColor(controlledValue) : picker?.color;
    return raw && colorSpace ? raw.toFormat(colorSpace) : raw;
  }, [colorSpace, controlledValue, picker?.color]);

  const initialModel = defaultValue ? parseColor(defaultValue) : null;
  const [color, setColor] = useControllable<ColorModel | null>(
    controlledModel,
    initialModel,
    (next) => {
      if (next) {
        picker?.setColor(next);
        picker?.commitColor(next);
      }
      onChange?.(next);
    },
  );
  const [focused, setFocused] = React.useState(false);
  const [text, setText] = React.useState(() => formatFieldColor(color, channel));

  React.useEffect(() => {
    if (!focused) setText(formatFieldColor(color, channel));
  }, [channel, color, focused]);

  const effDisabled = isDisabled || Boolean(picker?.isDisabled);

  const commit = React.useCallback(() => {
    if (effDisabled || isReadOnly) return;
    const trimmed = text.trim();
    if (trimmed === '') {
      setColor(null);
      return;
    }
    if (channel && color) {
      const parsedNum = Number(trimmed.replace(/[^0-9.-]/g, ''));
      if (Number.isFinite(parsedNum)) {
        const val = channel === 'alpha' && trimmed.includes('%') ? parsedNum / 100 : parsedNum;
        const next = color.withChannelValue(channel, val);
        setColor(next);
        setText(formatFieldColor(next, channel));
        return;
      }
      setText(formatFieldColor(color, channel));
      return;
    }
    const next = parseColor(
      trimmed.startsWith('#') || trimmed.includes('(') ? trimmed : `#${trimmed}`,
    );
    setColor(colorSpace ? next.toFormat(colorSpace) : next);
    setText(formatFieldColor(next, channel));
  }, [channel, color, colorSpace, effDisabled, isReadOnly, setColor, text]);

  const stepBy = React.useCallback(
    (delta: number) => {
      if (effDisabled || isReadOnly || !channel || !color) return;
      const range = color.getChannelRange(channel);
      const next = color.withChannelValue(
        channel,
        color.getChannelValue(channel) + delta * range.step,
      );
      setColor(next);
      setText(formatFieldColor(next, channel));
    },
    [channel, color, effDisabled, isReadOnly, setColor],
  );

  return (
    <FieldContext.Provider
      value={{
        id,
        labelId: `${id}-label`,
        descriptionId: `${id}-desc`,
        errorId: `${id}-error`,
        name,
        value: text,
        isDisabled: effDisabled,
        isReadOnly,
        isRequired,
        isInvalid,
        validationErrors: [],
        fullWidth,
        variant: resolvedVariant,
      }}
    >
      <ColorFieldContext.Provider
        value={{
          id,
          name,
          text,
          setText,
          commit,
          stepBy,
          focused,
          setFocused,
          isDisabled: effDisabled,
          isReadOnly,
          isInvalid,
          isRequired,
          fullWidth,
          variant: resolvedVariant,
          size,
        }}
      >
        <Stack
          gapPx={6}
          className={className}
          dataKind="color-field"
          style={composeStyles(fullWidth ? { layout: { width: pct(100) } } : undefined, style)}
        >
          {children ?? (
            <ColorFieldGroup>
              <ColorFieldInput />
            </ColorFieldGroup>
          )}
        </Stack>
      </ColorFieldContext.Provider>
    </FieldContext.Provider>
  );
}

export function ColorFieldGroup({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const cf = React.useContext(ColorFieldContext);
  const skin = useSkin(inputContract.name, { size: cf?.size ?? 'md' });
  const dim = CONTROL_SIZES[cf?.size ?? 'md'];
  return (
    <Row
      role="group"
      gapPx={6}
      align="center"
      className={className}
      dataKind="color-field-group"
      style={composeStyles(
        skin.style(
          'field',
          {
            layout: {
              display: 'inline-flex',
              direction: 'row',
              alignItems: 'center',
              minHeight: px(dim.height),
              padding: insets(0, 10),
              ...(cf?.fullWidth ? { width: pct(100) } : {}),
            },
            material: new SolidMaterial(
              colorToken(cf?.variant === 'secondary' ? 'surfaceSecondary' : 'card'),
            ),
            corners: corners(theme.palette.radii.field),
            border: {
              width: cf?.focused ? 1.5 : 1,
              style: 'solid',
              color: cf?.isInvalid
                ? colorToken('critical')
                : cf?.focused
                  ? colorToken('focusRing')
                  : colorToken('border'),
            },
            opacity: cf?.isDisabled ? 0.5 : 1,
          },
          ['field', 'card'],
        ),
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function ColorFieldInput({
  placeholder = '#000000',
  'aria-label': ariaLabel,
  className,
  style,
}: {
  readonly placeholder?: string;
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const cf = React.useContext(ColorFieldContext);
  const handleKeyDown = (event: HostKeyEvent) => {
    if (!cf || cf.isDisabled || cf.isReadOnly) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      cf.stepBy(1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      cf.stepBy(-1);
    } else if (event.key === 'Enter') {
      cf.commit();
    }
  };
  return (
    <TextInput
      id={cf?.id}
      name={cf?.name}
      value={cf?.text ?? ''}
      placeholder={placeholder}
      disabled={cf?.isDisabled}
      readOnly={cf?.isReadOnly}
      required={cf?.isRequired}
      ariaLabel={ariaLabel}
      ariaInvalid={cf?.isInvalid}
      className={className}
      style={composeStyles(
        {
          layout: { flexGrow: 1, minWidth: px(72), padding: insets(6, 2) },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          typography: { fontFamily: 'mono', size: 13, color: colorToken('textPrimary') },
        },
        style,
      )}
      onChange={(next) => cf?.setText(next)}
      onFocus={() => cf?.setFocused(true)}
      onBlur={() => {
        cf?.setFocused(false);
        cf?.commit();
      }}
      onKeyDown={handleKeyDown}
    />
  );
}

export function ColorFieldPrefix({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box className={className} style={composeStyles({ layout: { flexShrink: 0 } }, style)}>
      {children}
    </Box>
  );
}

export function ColorFieldSuffix({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Box className={className} style={composeStyles({ layout: { flexShrink: 0 } }, style)}>
      {children}
    </Box>
  );
}

export const ColorField = Object.assign(ColorFieldRoot, {
  Group: ColorFieldGroup,
  Input: ColorFieldInput,
  Prefix: ColorFieldPrefix,
  Suffix: ColorFieldSuffix,
});
