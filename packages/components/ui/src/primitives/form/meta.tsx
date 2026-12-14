/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { colorToken, insets, px, SolidMaterial, transparentColor, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { isIconifyIconData } from '../icons/svg-parse.js';
import type { IconSource } from '../icons/types.js';
import { normalizeSystemIcon } from '../layout/style-context.js';
import { useFieldContext } from './context.js';

export type LabelStyleVariant = 'automatic' | 'titleAndIcon' | 'iconOnly' | 'titleOnly';

export interface LabelProps {
  readonly id?: string;
  readonly htmlFor?: string;
  readonly title?: React.ReactNode;
  readonly icon?: IconSource | React.ReactNode;
  readonly systemImage?: IconSource;
  readonly labelStyle?: LabelStyleVariant;
  readonly isRequired?: boolean;
  readonly isDisabled?: boolean;
  readonly isInvalid?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function isLucideIconValue(value: unknown): value is LucideIcon {
  return typeof value === 'object' && value !== null && 'render' in value;
}

function renderLabelIcon(icon: IconSource | React.ReactNode): React.ReactElement {
  if (typeof icon === 'string') return <KgxIcon icon={normalizeSystemIcon(icon)} size={14} />;
  if (React.isValidElement(icon)) return icon;
  if (isIconifyIconData(icon) || isLucideIconValue(icon)) {
    return <KgxIcon icon={icon} size={14} />;
  }
  return <Box>{icon}</Box>;
}

/** Accessible label that inherits field validation state and optionally pairs a leading icon with text. */
export function Label({
  id,
  htmlFor,
  title,
  icon,
  systemImage,
  labelStyle = 'automatic',
  isRequired,
  isDisabled,
  isInvalid,
  className,
  style,
  children,
}: LabelProps): React.ReactElement {
  const field = useFieldContext();
  const required = isRequired ?? field?.isRequired ?? false;
  const disabled = isDisabled ?? field?.isDisabled ?? false;
  const invalid = isInvalid ?? field?.isInvalid ?? false;
  const iconSpec = icon ?? systemImage;
  const labelText = children ?? title;

  if (iconSpec !== undefined) {
    const showIcon = labelStyle !== 'titleOnly';
    const showTitle = labelStyle !== 'iconOnly';
    return (
      <Row
        id={id ?? field?.labelId}
        align="center"
        gapPx={6}
        className={className}
        dataAttrs={{
          required: required ? 'true' : undefined,
          disabled: disabled ? 'true' : undefined,
          invalid: invalid ? 'true' : undefined,
        }}
        style={composeStyles(
          { layout: { display: 'inline-flex' }, opacity: disabled ? 0.5 : 1 },
          style,
        )}
      >
        {showIcon && (
          <Box
            ariaHidden
            style={{
              layout: { display: 'inline-flex', alignItems: 'center' },
              typography: { color: colorToken('accent') },
            }}
          >
            {renderLabelIcon(iconSpec)}
          </Box>
        )}
        {showTitle && (
          <Text
            semantic="label"
            htmlFor={htmlFor ?? field?.id}
            size={13}
            weight={500}
            tone={invalid ? 'critical' : 'primary'}
            style={{ selectNone: true }}
          >
            {labelText}
            {required && (
              <Text tone="critical" size={13} weight={600} ariaHidden>
                {' *'}
              </Text>
            )}
          </Text>
        )}
      </Row>
    );
  }

  return (
    <Text
      id={id ?? field?.labelId}
      semantic="label"
      htmlFor={htmlFor ?? field?.id}
      size={13}
      weight={500}
      tone={invalid ? 'critical' : 'primary'}
      className={className}
      dataAttrs={{
        required: required ? 'true' : undefined,
        disabled: disabled ? 'true' : undefined,
        invalid: invalid ? 'true' : undefined,
      }}
      style={composeStyles(
        {
          opacity: disabled ? 0.5 : 1,
          selectNone: true,
        },
        style,
      )}
    >
      {labelText}
      {required && (
        <Text tone="critical" size={13} weight={600} ariaHidden>
          {' *'}
        </Text>
      )}
    </Text>
  );
}

export interface DescriptionProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

/** Helper description bound to the enclosing field via `aria-describedby`. */
export function Description({
  id,
  className,
  style,
  children,
}: DescriptionProps): React.ReactElement {
  const field = useFieldContext();
  return (
    <Text
      id={id ?? field?.descriptionId}
      size={12}
      tone="muted"
      className={className}
      style={composeStyles({ typography: { lineHeight: 1.4 } }, style)}
    >
      {children}
    </Text>
  );
}

export interface ErrorMessageProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

/** Always-rendered validation error text for standalone or custom-controlled forms. */
export function ErrorMessage({
  id,
  className,
  style,
  children,
}: ErrorMessageProps): React.ReactElement | null {
  if (children == null || children === false) return null;
  return (
    <Text
      id={id}
      role="alert"
      ariaLive="polite"
      size={12}
      weight={500}
      tone="critical"
      className={className}
      style={composeStyles({ typography: { lineHeight: 1.35 } }, style)}
    >
      {children}
    </Text>
  );
}

export interface FieldErrorRenderProps {
  readonly isInvalid: boolean;
  readonly validationErrors: readonly string[];
}

export interface FieldErrorProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((state: FieldErrorRenderProps) => React.ReactNode);
}

/** Field-aware validation error that renders only when the enclosing field is invalid. */
export function FieldError({
  id,
  className,
  style,
  children,
}: FieldErrorProps): React.ReactElement | null {
  const field = useFieldContext();
  const isInvalid = field ? field.isInvalid : true;
  const validationErrors = field?.validationErrors ?? [];
  if (!isInvalid) return null;
  const content =
    typeof children === 'function'
      ? children({ isInvalid, validationErrors })
      : (children ?? (validationErrors.length > 0 ? validationErrors.join(' ') : null));
  if (content == null || content === false) return null;
  return (
    <ErrorMessage id={id ?? field?.errorId} className={className} style={style}>
      {content}
    </ErrorMessage>
  );
}

export interface FieldsetProps {
  readonly id?: string;
  readonly disabled?: boolean;
  readonly isDisabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: FieldsetProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

function FieldsetRoot(props: FieldsetProps): React.ReactElement {
  const { id, disabled, isDisabled, className, style, render, children } = props;
  if (render) return render(props);
  const off = isDisabled ?? disabled ?? false;
  return (
    <Box
      id={id}
      semantic="fieldset"
      disabled={off}
      className={className}
      dataKind="fieldset"
      style={composeStyles(
        {
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(16),
            padding: insets(0),
          },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          opacity: off ? 0.55 : 1,
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export interface FieldsetPartProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function FieldsetLegend({
  id,
  className,
  style,
  children,
}: FieldsetPartProps): React.ReactElement {
  return (
    <Box
      id={id}
      semantic="legend"
      className={className}
      dataKind="fieldset-legend"
      style={composeStyles(
        {
          layout: { padding: insets(0) },
          typography: { size: 15, weight: 600, color: colorToken('textPrimary') },
        },
        style,
      )}
    >
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text size={15} weight={600} tone="primary">
          {children}
        </Text>
      ) : (
        children
      )}
    </Box>
  );
}

export function FieldsetGroup({
  id,
  className,
  style,
  children,
}: FieldsetPartProps): React.ReactElement {
  return (
    <Stack id={id} gapPx={12} className={className} style={style}>
      {children}
    </Stack>
  );
}

export function FieldsetActions({
  id,
  className,
  style,
  children,
}: FieldsetPartProps): React.ReactElement {
  return (
    <Row id={id} gapPx={8} justify="end" className={className} style={style}>
      {children}
    </Row>
  );
}

export const Fieldset = Object.assign(FieldsetRoot, {
  Legend: FieldsetLegend,
  Group: FieldsetGroup,
  Actions: FieldsetActions,
});
