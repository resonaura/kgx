/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { composeStyles } from '../styles/sheet.js';
import { fitColumns } from '@kgx/ir';
import { Row, type RowProps } from '../primitives/elements.js';
import { useAdaptive } from './context.js';

/** Whether the container is narrower than `width` at the reader's text size. */
export function useNarrow(width: number): boolean {
  return useAdaptive(({ container, textScale }) => container.width < width * textScale);
}

/** How many columns of at least `min` fit in the container at the reader's text size. */
export function useColumns(options: {
  readonly min: number;
  readonly limit?: number;
  readonly gap?: number;
}): number {
  const { min, limit, gap } = options;
  return useAdaptive(
    ({ container, textScale }) =>
      fitColumns({ available: container.width, min: min * textScale, gap, limit }).columns,
  );
}

export interface AdaptiveRowProps extends Omit<RowProps, 'wrap'> {
  /** Below this container width the parts go under each other. */
  readonly stackBelow?: number;
}

/** A row, such as a name and a wide control, that becomes a column where both do not fit. */
export function AdaptiveRow({
  stackBelow = 460,
  align = 'center',
  gapPx = 12,
  style,
  ...rest
}: AdaptiveRowProps): React.ReactElement {
  const stacked = useNarrow(stackBelow);
  return (
    <Row
      {...rest}
      align={stacked ? 'start' : align}
      gapPx={stacked ? Math.min(gapPx, 8) : gapPx}
      style={composeStyles(style, { layout: { direction: stacked ? 'column' : 'row' } })}
    />
  );
}
