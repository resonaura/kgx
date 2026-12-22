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
import { Box } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import type { IconSource } from '../../icons/types.js';
import { normalizeSystemIcon } from '../../layout/style-context.js';

export type PickerIcon = IconSource | React.ReactElement;

export function OptionIcon({ icon }: { readonly icon?: PickerIcon }) {
  if (icon === undefined) return null;
  return (
    <Box ariaHidden style={{ layout: { flexShrink: 0 }, pointerEvents: 'none' }}>
      {React.isValidElement(icon) ? icon : <KgxIcon icon={normalizeSystemIcon(icon)} size={14} />}
    </Box>
  );
}

export function usePickerHover(disabled: boolean, open: boolean) {
  const [hovered, setHovered] = React.useState(false);
  return {
    active: !disabled && (hovered || open),
    onPointerEnter: () => setHovered(true),
    onPointerLeave: () => setHovered(false),
  };
}

/** Keep text and chevrons stationary when the full hover background replaces the disk. */
export function compactPickerStyle(
  active: boolean,
  disabled: boolean,
  invalid?: boolean,
): UiStyleSpec {
  return {
    layout: {
      display: 'inline-flex',
      direction: 'row',
      alignItems: 'center',
      justifyContent: 'end',
      height: px(24),
      minWidth: px(0),
      maxWidth: pct(100),
      gap: px(8),
      padding: insets(0, 4, 0, 12),
      overflow: 'hidden',
    },
    material: new SolidMaterial(active ? colorToken('glassWithin') : transparentColor),
    border: { width: invalid ? 1 : 0, style: 'solid', color: colorToken('critical') },
    corners: corners(6, 'superellipse', 1.4),
    typography: { color: colorToken('textPrimary') },
    opacity: disabled ? 0.38 : 1,
    cursor: disabled ? 'default' : 'pointer',
    states: {
      focus: {
        shadows: [
          {
            offsetX: 0,
            offsetY: 0,
            blurRadius: 0,
            spreadRadius: 2,
            color: colorToken('focusRing'),
          },
        ],
      },
    },
  };
}

export function PickerIndicator({
  active,
  children,
  style,
  className,
}: {
  readonly active: boolean;
  readonly children?: React.ReactNode;
  readonly style?: UiStyleSpec;
  readonly className?: string;
}) {
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="picker-indicator"
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          width: px(20),
          height: px(20),
        },
        material: new SolidMaterial(active ? transparentColor : colorToken('glassWithin')),
        corners: corners(10, 'round'),
        pointerEvents: 'none',
        ...style,
      }}
    >
      {children ?? <KgxIcon name="chevrons-up-down" size={14} strokeWidth={2.4} />}
    </Box>
  );
}
