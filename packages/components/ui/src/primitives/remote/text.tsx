/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ColorValue } from '@kgx/ir';
import { Text } from '../elements.js';
import { useViewingUnit } from './item.js';

/** Words in the sizes of a screen across the room. */
export function RemoteText({
  size,
  weight = 500,
  color,
  lines = 1,
  heading = false,
  children,
}: {
  /** In viewing units. Under 11 nobody reads it from a sofa. */
  readonly size: number;
  readonly weight?: 400 | 500 | 600 | 700;
  readonly color?: ColorValue;
  readonly lines?: number;
  readonly heading?: boolean;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const unit = useViewingUnit();
  return (
    <Text
      weight={weight}
      role={heading ? 'heading' : undefined}
      style={{
        typography: {
          size: Math.round(size * unit * 2) / 2,
          lineHeight: 1.25,
          maxLines: lines,
          ...(color ? { color } : {}),
        },
      }}
    >
      {children}
    </Text>
  );
}
