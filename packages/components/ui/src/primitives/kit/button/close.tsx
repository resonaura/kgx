/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import type { ControlSize } from '../../../tokens/controls.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Button, type ButtonRenderState } from '../button.js';
import type { ButtonVariant } from './variants.js';
import { useSay } from '../../provider/language.js';

export type CloseButtonVariant = 'default' | ButtonVariant;

export interface CloseButtonProps {
  readonly id?: string;
  readonly variant?: CloseButtonVariant;
  readonly size?: ControlSize;
  readonly isDisabled?: boolean;
  readonly disabled?: boolean;
  readonly 'aria-label'?: string;
  readonly 'aria-labelledby'?: string;
  readonly 'aria-describedby'?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onPress?: () => void;
  readonly onClick?: () => void;
  readonly children?: React.ReactNode | ((state: ButtonRenderState) => React.ReactNode);
}

/** Accessible icon button for dismissing overlays, alerts, chips and drawers. */
export function CloseButton({
  id,
  variant = 'default',
  size = 'sm',
  isDisabled,
  disabled,
  'aria-label': ownAriaLabel,
  className,
  style,
  onPress,
  onClick,
  children,
}: CloseButtonProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Close');
  const iconSize = size === 'lg' ? 16 : size === 'md' ? 14 : 12;
  const defaultIcon = <KgxIcon name="close" size={iconSize} strokeWidth={1.85} />;
  const resolvedVariant: ButtonVariant = variant === 'default' ? 'ghost' : variant;
  return (
    <Button
      id={id}
      variant={resolvedVariant}
      size={size}
      isDisabled={isDisabled ?? disabled}
      isIconOnly
      aria-label={ariaLabel}
      className={className}
      style={style}
      onPress={onPress}
      onClick={onClick}
      icon={typeof children === 'function' ? undefined : (children ?? defaultIcon)}
    >
      {typeof children === 'function' ? children : undefined}
    </Button>
  );
}
