/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, insets, SolidMaterial, transparentColor, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box, Heading, Row, Stack, Text } from '../elements.js';
import { Card as KitCard, type CardProps as KitCardProps } from '../kit/card.js';

export type CardVariant = 'plain' | 'glass' | 'default' | 'secondary' | 'tertiary' | 'transparent';

export interface CompoundCardProps extends Omit<KitCardProps, 'variant'> {
  readonly variant?: CardVariant;
}

function CardRoot({ variant = 'plain', style, ...rest }: CompoundCardProps): React.ReactElement {
  if (variant === 'plain' || variant === 'glass') {
    return <KitCard {...rest} variant={variant} style={style} />;
  }
  const extraStyle: UiStyleSpec | undefined =
    variant === 'secondary'
      ? { material: new SolidMaterial(colorToken('surfaceSecondary')) }
      : variant === 'tertiary'
        ? { material: new SolidMaterial(colorToken('surfaceElevated')) }
        : variant === 'transparent'
          ? {
              material: new SolidMaterial(transparentColor),
              border: { width: 0, style: 'none', color: transparentColor },
              glassRim: false,
            }
          : undefined;
  return <KitCard {...rest} variant="plain" style={composeStyles(extraStyle, style)} />;
}

export interface CardPartProps {
  readonly id?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

export function CardHeader({ id, className, style, children }: CardPartProps): React.ReactElement {
  return (
    <Stack
      id={id}
      gapPx={4}
      className={className}
      dataKind="card-header"
      style={composeStyles({ layout: { padding: insets(0, 0, 12, 0) } }, style)}
    >
      {children}
    </Stack>
  );
}

export function CardTitle({ id, className, style, children }: CardPartProps): React.ReactElement {
  return (
    <Heading id={id} level={3} size={16} weight={600} className={className} style={style}>
      {children}
    </Heading>
  );
}

export function CardDescription({
  id,
  className,
  style,
  children,
}: CardPartProps): React.ReactElement {
  return (
    <Text
      id={id}
      size={13}
      tone="muted"
      className={className}
      style={composeStyles({ typography: { lineHeight: 1.45 } }, style)}
    >
      {children}
    </Text>
  );
}

export function CardContent({ id, className, style, children }: CardPartProps): React.ReactElement {
  return (
    <Box
      id={id}
      className={className}
      dataKind="card-content"
      style={composeStyles(
        { layout: { display: 'flex', direction: 'column', flexGrow: 1 } },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function CardFooter({ id, className, style, children }: CardPartProps): React.ReactElement {
  return (
    <Row
      id={id}
      gapPx={8}
      align="center"
      justify="end"
      className={className}
      dataKind="card-footer"
      style={composeStyles({ layout: { padding: insets(14, 0, 0, 0) } }, style)}
    >
      {children}
    </Row>
  );
}

export const Card = Object.assign(CardRoot, {
  Header: CardHeader,
  Title: CardTitle,
  Description: CardDescription,
  Content: CardContent,
  Footer: CardFooter,
});
