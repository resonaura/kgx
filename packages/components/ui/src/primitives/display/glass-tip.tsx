/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  mixColor,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type ColorValue,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { parseColorInput } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box } from '../elements.js';
import type { IconSource } from '../icons/types.js';
import { useControllable } from '../kit/controllable.js';
import { Popover, PopoverArrow, PopoverContent, PopoverTrigger } from '../overlay/popover.js';
import {
  ContainerRelativeShape,
  ContainerShapeProvider,
  TipView,
  type ContainerRelativeShapeProps,
  type TipAction,
} from './materials.js';

export interface GlassEffectContainerProps {
  readonly id?: string;
  readonly spacing?: number;
  readonly direction?: 'row' | 'column';
  readonly wrap?: boolean;
  readonly paddingPx?: number;
  readonly radiusPx?: number;
  readonly ambientTint?: string | ColorValue;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

/**
 * Coordinates spacing, concentric corner radius, and optional ambient halo for grouped
 * `Glass` / `MaterialSurface` elements.
 */
export function GlassEffectContainer({
  id,
  spacing = 12,
  direction = 'row',
  wrap = true,
  paddingPx = 10,
  radiusPx,
  ambientTint,
  className,
  style,
  children,
}: GlassEffectContainerProps): React.ReactElement {
  const { theme } = useKgxUi();
  const resolvedRadius = radiusPx ?? theme.palette.radii.card + 6;
  const resolvedTint =
    ambientTint !== undefined
      ? mixColor(transparentColor, parseColorInput(ambientTint, colorToken('glassRegular')), 0.14)
      : transparentColor;

  return (
    <ContainerShapeProvider radiusPx={resolvedRadius}>
      <Box
        id={id}
        className={className}
        dataKind="glass-effect-container"
        style={composeStyles(
          {
            layout: {
              display: 'flex',
              direction,
              wrap: direction === 'row' && wrap ? 'wrap' : 'nowrap',
              alignItems: 'center',
              gap: px(spacing),
              padding: insets(paddingPx),
            },
            material: new SolidMaterial(resolvedTint),
            corners: corners(resolvedRadius, 'superellipse', 1.4),
            ...(ambientTint !== undefined
              ? { border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') } }
              : {}),
          },
          style,
        )}
      >
        {children}
      </Box>
    </ContainerShapeProvider>
  );
}

/** Concentric rectangle automatically inheriting its enclosing container corner radius. */
export function ConcentricRectangle({
  inset = 8,
  ...rest
}: ContainerRelativeShapeProps): React.ReactElement {
  return <ContainerRelativeShape inset={inset} {...rest} />;
}

export interface PopoverTipProps {
  readonly id?: string;
  readonly title: React.ReactNode;
  readonly message?: React.ReactNode;
  readonly icon?: IconSource;
  readonly actions?: readonly TipAction[];
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly isPresented?: boolean;
  readonly defaultPresented?: boolean;
  readonly onPresentedChange?: (open: boolean) => void;
  readonly onDismiss?: () => void;
  readonly maxWidth?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children: React.ReactNode;
}

/**
 * Anchored onboarding tip popover composing `@kgx/ui` `Popover` and `TipView`.
 */
export function PopoverTip({
  id,
  title,
  message,
  icon = 'sparkles',
  actions,
  placement = 'bottom',
  isPresented: controlledOpen,
  defaultPresented = false,
  onPresentedChange,
  onDismiss,
  maxWidth = 300,
  className,
  style,
  children,
}: PopoverTipProps): React.ReactElement {
  const [open, setOpen] = useControllable(controlledOpen, defaultPresented, onPresentedChange);

  const handleDismiss = React.useCallback(() => {
    setOpen(false);
    onDismiss?.();
  }, [onDismiss, setOpen]);

  return (
    <Popover
      id={id}
      isOpen={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onDismiss?.();
      }}
      placement={placement}
      className={className}
      style={style}
    >
      <PopoverTrigger>{children}</PopoverTrigger>
      <PopoverContent
        style={{
          layout: { padding: insets(0), maxWidth: px(maxWidth) },
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
        }}
      >
        <PopoverArrow />
        <TipView
          title={title}
          message={message}
          icon={icon}
          actions={actions}
          isPresented={open}
          onDismiss={handleDismiss}
          style={{ layout: { width: pct(100) } }}
        />
      </PopoverContent>
    </Popover>
  );
}
