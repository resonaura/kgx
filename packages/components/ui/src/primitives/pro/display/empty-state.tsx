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
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { useKgxUi } from '../../context.js';
import { Heading, Row, Stack, Text } from '../../elements.js';

export interface EmptyStateProps {
  readonly id?: string;
  readonly size?: ControlSize;
  readonly variant?: 'default' | 'outline';
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly render?: (props: EmptyStateProps) => React.ReactElement;
  readonly children?: React.ReactNode;
}

function EmptyStateRoot(props: EmptyStateProps): React.ReactElement {
  const { theme } = useKgxUi();
  const { id, size = 'md', variant = 'default', className, style, render, children } = props;
  if (render) return render(props);
  const pad = size === 'lg' ? 40 : size === 'sm' ? 20 : 28;
  return (
    <Stack
      id={id}
      align="center"
      justify="center"
      gapPx={12}
      className={className}
      dataKind="empty-state"
      style={composeStyles(
        {
          layout: { width: pct(100), padding: insets(pad) },
          material: new SolidMaterial(
            variant === 'outline' ? colorToken('surface') : transparentColor,
          ),
          corners: corners(theme.palette.radii.card),
          border:
            variant === 'outline'
              ? { width: 1, style: 'dashed', color: colorToken('border') }
              : { width: 0, style: 'none', color: transparentColor },
        },
        style,
      )}
    >
      {children}
    </Stack>
  );
}

export function EmptyStateHeader({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Stack align="center" gapPx={6} className={className} style={style}>
      {children}
    </Stack>
  );
}

export function EmptyStateMedia({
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
      justify="center"
      className={className}
      style={composeStyles(
        {
          layout: { padding: insets(10) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(999, 'round'),
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function EmptyStateTitle({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Heading
      level={3}
      size={16}
      weight={600}
      className={className}
      style={composeStyles({ typography: { align: 'center' } }, style)}
    >
      {children}
    </Heading>
  );
}

export function EmptyStateDescription({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text
      size={13.5}
      tone="muted"
      className={className}
      style={composeStyles(
        { typography: { align: 'center', lineHeight: 1.45 }, layout: { maxWidth: px(360) } },
        style,
      )}
    >
      {children}
    </Text>
  );
}

export function EmptyStateContent({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row align="center" justify="center" gapPx={8} className={className} style={style}>
      {children}
    </Row>
  );
}

export const EmptyState = Object.assign(EmptyStateRoot, {
  Header: EmptyStateHeader,
  Media: EmptyStateMedia,
  Title: EmptyStateTitle,
  Description: EmptyStateDescription,
  Content: EmptyStateContent,
});
