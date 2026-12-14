/* SPDX-License-Identifier: Apache-2.0. */
import type { ReactElement } from 'react';
import { composeStyles } from '../../styles/sheet.js';
import { Divider, type DividerProps } from './divider.js';

export interface SeparatorProps extends DividerProps {
  readonly variant?: 'default' | 'secondary' | 'tertiary';
}

/** A themed visual or semantic boundary, using the existing Divider host primitive. */
export function Separator({
  variant = 'default',
  isDecorative = false,
  style,
  ...props
}: SeparatorProps): ReactElement {
  const opacity = variant === 'secondary' ? 0.65 : variant === 'tertiary' ? 0.35 : 1;
  return (
    <Divider {...props} isDecorative={isDecorative} style={composeStyles({ opacity }, style)} />
  );
}
