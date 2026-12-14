/* SPDX-License-Identifier: Apache-2.0. */
import { createContext } from 'react';
import { corners, pct, px, type UiStyleSpec } from '@kgx/ir';

export interface ButtonGroupLayout {
  readonly orientation: 'horizontal' | 'vertical';
  readonly index: number;
  readonly count: number;
  readonly fullWidth: boolean;
}

// Boolean values preserve the existing toolbar grouping behavior.
export const ButtonGroupContext = createContext<boolean | ButtonGroupLayout>(false);

export function groupSurface(
  style: UiStyleSpec,
  group: ButtonGroupLayout | undefined,
): UiStyleSpec {
  if (!group) return style;
  const radius = style.corners ?? corners(0);
  const first = group.index === 0;
  const last = group.index === group.count - 1;
  const horizontal = group.orientation === 'horizontal';
  return {
    ...style,
    corners: {
      ...radius,
      topLeft: first ? radius.topLeft : 0,
      topRight: (horizontal ? last : first) ? radius.topRight : 0,
      bottomRight: last ? radius.bottomRight : 0,
      bottomLeft: (horizontal ? first : last) ? radius.bottomLeft : 0,
    },
  };
}

export function groupRoot(group: ButtonGroupLayout | undefined): UiStyleSpec | undefined {
  if (!group?.fullWidth) return undefined;
  return {
    layout: {
      flexGrow: group.orientation === 'horizontal' ? 1 : 0,
      flexShrink: 1,
      minWidth: px(0),
      width: group.orientation === 'horizontal' ? px(0) : pct(100),
    },
  };
}
