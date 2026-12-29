/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, px, SolidMaterial, transparentColor, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { Box, Pressable } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { useSay } from '../provider/language.js';

export interface NumberFieldRenderState {
  readonly value: number;
  readonly isFocused: boolean;
  readonly isFocusWithin: boolean;
  readonly isFocusVisible: boolean;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
}

export interface NumberFieldCtx {
  readonly id: string;
  readonly name?: string;
  readonly value: number;
  readonly text: string;
  readonly minValue: number;
  readonly maxValue: number;
  readonly step: number;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isInvalid: boolean;
  readonly isRequired: boolean;
  readonly fullWidth: boolean;
  readonly variant: 'primary' | 'secondary';
  readonly size: ControlSize;
  readonly focused: boolean;
  readonly setFocused: (focused: boolean) => void;
  readonly onTextChange: (text: string) => void;
  readonly commitText: () => void;
  readonly stepBy: (dir: 1 | -1, multiplier?: number) => void;
  readonly setNumeric: (value: number) => void;
}

export const NumberFieldContext = React.createContext<NumberFieldCtx | null>(null);

export interface NumberFieldStepButtonProps {
  readonly 'aria-label'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function StepButton({
  dir,
  'aria-label': ariaLabel,
  className,
  style,
  children,
}: NumberFieldStepButtonProps & { readonly dir: 1 | -1 }): React.ReactElement {
  const t = useSay();
  const nf = React.useContext(NumberFieldContext);
  const atBound =
    nf != null &&
    Number.isFinite(nf.value) &&
    (dir === -1 ? nf.value <= nf.minValue : nf.value >= nf.maxValue);
  const disabled = Boolean(nf?.isDisabled || nf?.isReadOnly || atBound);
  return (
    <Pressable
      ariaLabel={ariaLabel ?? (dir === -1 ? t('Decrement') : t('Increment'))}
      disabled={disabled}
      className={className}
      dataKind={dir === -1 ? 'number-field-decrement' : 'number-field-increment'}
      onActivate={() => {
        if (!disabled) nf?.stepBy(dir);
      }}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(32),
            alignSelf: 'stretch',
            flexShrink: 0,
          },
          material: new SolidMaterial(transparentColor),
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides:
              dir === -1
                ? { right: { width: 1, color: colorToken('borderSubtle') } }
                : { left: { width: 1, color: colorToken('borderSubtle') } },
          },
          typography: { color: colorToken('textPrimary') },
          opacity: disabled ? 0.35 : 1,
          cursor: disabled ? 'default' : 'pointer',
          states: disabled
            ? undefined
            : {
                hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
                pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
              },
        },
        style,
      )}
    >
      <Box ariaHidden style={{ pointerEvents: 'none' }}>
        {children ?? <KgxIcon name={dir === -1 ? 'minus' : 'plus'} size={14} strokeWidth={1.75} />}
      </Box>
    </Pressable>
  );
}

export function NumberFieldDecrementButton(props: NumberFieldStepButtonProps): React.ReactElement {
  return <StepButton {...props} dir={-1} />;
}

export function NumberFieldIncrementButton(props: NumberFieldStepButtonProps): React.ReactElement {
  return <StepButton {...props} dir={1} />;
}
