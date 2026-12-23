/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  px,
  SolidMaterial,
  transparentColor,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import type { ControlSize } from '../../tokens/controls.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box, Row, Text } from '../elements.js';

export type BadgeColor = 'default' | 'accent' | 'success' | 'warning' | 'danger';
export type BadgeVariant = 'primary' | 'secondary' | 'soft';
export type BadgePlacement = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';

const COLOR_BG: Readonly<Record<BadgeColor, SemanticColorToken>> = {
  default: 'surfaceElevated',
  accent: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'critical',
};
const COLOR_FG: Readonly<Record<BadgeColor, SemanticColorToken>> = {
  default: 'textPrimary',
  accent: 'accentForeground',
  success: 'successForeground',
  warning: 'warningForeground',
  danger: 'criticalForeground',
};

export interface BadgeProps {
  readonly id?: string;
  readonly color?: BadgeColor;
  readonly variant?: BadgeVariant;
  readonly size?: ControlSize;
  readonly placement?: BadgePlacement;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

const BadgeAnchoredContext = React.createContext(false);

function BadgeRoot({
  id,
  color = 'accent',
  variant = 'primary',
  size = 'md',
  placement = 'top-right',
  className,
  style,
  children,
}: BadgeProps): React.ReactElement {
  const anchored = React.useContext(BadgeAnchoredContext);
  const retro = useRetroLook();
  const isDot = children == null || children === '';
  const dim = isDot
    ? size === 'lg'
      ? 12
      : size === 'sm'
        ? 8
        : 10
    : size === 'lg'
      ? 22
      : size === 'sm'
        ? 16
        : 18;
  const bgToken = COLOR_BG[color];
  const material =
    variant === 'soft' && color !== 'default'
      ? new SolidMaterial(mixColor(colorToken('surface'), colorToken(bgToken), 0.18))
      : variant === 'secondary'
        ? new SolidMaterial(colorToken('surfaceSecondary'))
        : new SolidMaterial(colorToken(bgToken));
  const fg =
    variant === 'primary'
      ? colorToken(COLOR_FG[color])
      : color === 'default'
        ? colorToken('textPrimary')
        : colorToken(bgToken);

  const placementInset = anchored
    ? {
        position: 'absolute' as const,
        inset: {
          ...(placement.startsWith('top') ? { top: px(-4) } : { bottom: px(-4) }),
          ...(placement.endsWith('right') ? { right: px(-4) } : { left: px(-4) }),
        },
        zIndex: 2,
      }
    : undefined;

  return (
    <Box
      id={id}
      className={className}
      dataKind="badge"
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minWidth: px(dim),
            height: px(dim),
            padding: isDot ? insets(0) : insets(0, 6),
            ...placementInset,
          },
          material,
          corners: corners(retro ? (isDot ? 999 : retro.radii.badge) : 999, 'round'),
          border: anchored
            ? { width: 1.5, style: 'solid', color: colorToken('surface') }
            : variant === 'secondary'
              ? { width: 1, style: 'solid', color: colorToken('border') }
              : { width: 0, style: 'none', color: transparentColor },
          typography: { size: size === 'sm' ? 10 : 11, weight: 600, color: fg },
        },
        style,
      )}
    >
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text size={size === 'sm' ? 10 : 11} weight={600} style={{ typography: { color: fg } }}>
          {children}
        </Text>
      ) : (
        children
      )}
    </Box>
  );
}

export function BadgeAnchor({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <BadgeAnchoredContext.Provider value={true}>
      <Box
        className={className}
        dataKind="badge-anchor"
        style={composeStyles({ layout: { position: 'relative', display: 'inline-flex' } }, style)}
      >
        {children}
      </Box>
    </BadgeAnchoredContext.Provider>
  );
}

export function BadgeLabel({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Text size={11} weight={600} className={className} style={style}>
      {children}
    </Text>
  );
}

export const Badge = Object.assign(BadgeRoot, {
  Anchor: BadgeAnchor,
  Label: BadgeLabel,
});

export type ChipColor = BadgeColor;
export type ChipVariant = 'primary' | 'secondary' | 'tertiary' | 'soft';

export interface ChipProps {
  readonly id?: string;
  readonly color?: ChipColor;
  readonly variant?: ChipVariant;
  readonly size?: ControlSize;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

const ChipFgContext = React.createContext<ReturnType<typeof colorToken>>(colorToken('textPrimary'));

function ChipRoot({
  id,
  color = 'default',
  variant = 'soft',
  size = 'md',
  className,
  style,
  children,
}: ChipProps): React.ReactElement {
  const retro = useRetroLook();
  const bgToken = COLOR_BG[color];
  const material =
    variant === 'primary'
      ? new SolidMaterial(colorToken(bgToken))
      : variant === 'secondary'
        ? new SolidMaterial(colorToken('surfaceSecondary'))
        : variant === 'tertiary'
          ? new SolidMaterial(transparentColor)
          : new SolidMaterial(
              color === 'default'
                ? colorToken('soft')
                : mixColor(colorToken('surface'), colorToken(bgToken), 0.16),
            );
  const fg =
    variant === 'primary'
      ? colorToken(COLOR_FG[color])
      : color === 'default'
        ? colorToken('textPrimary')
        : colorToken(bgToken);
  const padY = size === 'lg' ? 5 : size === 'sm' ? 2 : 3;
  const padX = size === 'lg' ? 12 : size === 'sm' ? 8 : 10;
  const fontSize = size === 'lg' ? 13 : size === 'sm' ? 11 : 12;

  return (
    <ChipFgContext.Provider value={fg}>
      <Row
        id={id}
        gapPx={5}
        align="center"
        className={className}
        dataKind="chip"
        dataAttrs={{ color, variant, size }}
        style={composeStyles(
          {
            layout: { display: 'inline-flex', padding: insets(padY, padX), flexShrink: 0 },
            material,
            corners: corners(retro ? retro.radii.chip : 999, 'round'),
            border:
              variant === 'secondary' || variant === 'tertiary'
                ? {
                    width: 1,
                    style: 'solid',
                    color: color === 'default' ? colorToken('border') : fg,
                  }
                : { width: 0, style: 'none', color: transparentColor },
            typography: { size: fontSize, weight: 500, color: fg },
          },
          style,
        )}
      >
        {typeof children === 'string' || typeof children === 'number' ? (
          <ChipLabel>{children}</ChipLabel>
        ) : (
          children
        )}
      </Row>
    </ChipFgContext.Provider>
  );
}

export function ChipLabel({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const fg = React.useContext(ChipFgContext);
  return (
    <Text
      size={12}
      weight={500}
      className={className}
      style={composeStyles({ typography: { color: fg } }, style)}
    >
      {children}
    </Text>
  );
}

export const Chip = Object.assign(ChipRoot, {
  Label: ChipLabel,
});
