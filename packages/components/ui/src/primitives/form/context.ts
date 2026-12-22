/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box } from '../elements.js';

export type SurfaceVariant = 'default' | 'secondary' | 'tertiary' | 'transparent';

export const SurfaceContext = React.createContext<SurfaceVariant>('default');

export function useSurfaceVariant(explicit?: SurfaceVariant): SurfaceVariant {
  const inherited = React.useContext(SurfaceContext);
  return explicit ?? inherited;
}

export interface SurfaceProps {
  readonly id?: string;
  readonly variant?: SurfaceVariant;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

/** Semantic surface container that sets elevation tokens and propagates surface level to descendants. */
export function Surface({
  id,
  variant = 'default',
  className,
  style,
  children,
}: SurfaceProps): React.ReactElement {
  const { theme } = useKgxUi();
  const material =
    variant === 'transparent'
      ? new SolidMaterial(transparentColor)
      : variant === 'secondary'
        ? new SolidMaterial(colorToken('surfaceSecondary'))
        : variant === 'tertiary'
          ? new SolidMaterial(colorToken('surfaceElevated'))
          : new SolidMaterial(colorToken('surface'));

  const nextSurface: SurfaceVariant = variant === 'default' ? 'secondary' : variant;
  return React.createElement(
    SurfaceContext.Provider,
    { value: nextSurface },
    React.createElement(
      Box,
      {
        id,
        className,
        dataKind: 'surface',
        dataAttrs: { variant },
        style: composeStyles(
          {
            layout: {
              display: 'flex',
              direction: 'column',
              padding: insets(variant === 'transparent' ? 0 : 12),
            },
            material,
            // In a part of the page with another theme the words are of the colour of that theme.
            typography: { color: colorToken('textPrimary') },
            corners: corners(theme.palette.radii.card),
            ...(variant !== 'transparent'
              ? { border: { width: 1, style: 'solid', color: colorToken('borderSubtle') } }
              : {}),
          },
          style,
        ),
      },
      children,
    ),
  );
}

export type ValidationErrors = Readonly<Record<string, string | readonly string[]>>;
export type FieldValidateFn<T = string> = (
  value: T,
) => string | readonly string[] | true | null | undefined;

export interface FormValidationContextValue {
  readonly validationErrors?: ValidationErrors;
  readonly validationBehavior: 'native' | 'aria';
  readonly registerValidator: (id: string, check: () => boolean) => () => void;
  readonly registerReset: (id: string, reset: () => void) => () => void;
}

export const FormValidationContext = React.createContext<FormValidationContextValue | null>(null);

export interface FieldContextValue {
  readonly id: string;
  readonly labelId: string;
  readonly descriptionId: string;
  readonly errorId: string;
  readonly name?: string;
  readonly value?: string;
  readonly onValueChange?: (value: string) => void;
  readonly onFocusChange?: (focused: boolean) => void;
  readonly isDisabled: boolean;
  readonly isReadOnly: boolean;
  readonly isRequired: boolean;
  readonly isInvalid: boolean;
  readonly validationErrors: readonly string[];
  readonly fullWidth: boolean;
  readonly variant?: 'primary' | 'secondary';
}

export const FieldContext = React.createContext<FieldContextValue | null>(null);

export function useFieldContext(): FieldContextValue | null {
  return React.useContext(FieldContext);
}

export function normalizeValidationErrors(
  result: string | readonly string[] | true | null | undefined,
): readonly string[] {
  if (result == null || result === true) return [];
  if (typeof result === 'string') return result.length > 0 ? [result] : [];
  return result.filter((entry) => entry.length > 0);
}

export function resolveFormErrors(
  form: FormValidationContextValue | null,
  name: string | undefined,
  explicitErrors?: string | readonly string[],
): readonly string[] {
  const fromExplicit = normalizeValidationErrors(explicitErrors);
  if (fromExplicit.length > 0) return fromExplicit;
  if (!form?.validationErrors || !name) return [];
  return normalizeValidationErrors(form.validationErrors[name]);
}
