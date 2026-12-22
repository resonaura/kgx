/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { fitColumns, insets, pct, px } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import type { BoxProps } from '../elements.js';
import { renderScrollableBox } from '../scroll/scroll-container.js';

export interface GridProps extends BoxProps {
  readonly columns?: number;
  readonly minColumnWidthPx?: number;
}

/**
 * Equal columns, at most `columns`. With `minColumnWidthPx`, columns that would be narrower than it
 * go to the next line, whatever the width of the window or the card the grid is in.
 */
export function Grid({
  columns = 2,
  minColumnWidthPx = 0,
  gapPx = 12,
  paddingPx,
  style,
  ...rest
}: GridProps): React.ReactElement {
  const ctx = useKgxUi();
  // The engine lays out a fixed number of columns, so it is told how many fit.
  const counts = minColumnWidthPx > 0 && ctx.contentHost.nativeInteractiveStates;
  const [width, setWidth] = React.useState(0);
  const fitting =
    counts && width > 0
      ? fitColumns({ available: width, min: minColumnWidthPx, gap: gapPx, limit: columns }).columns
      : columns;
  const { onLayout } = rest;
  const merged = composeStyles(
    {
      layout: {
        display: 'grid',
        gridColumns: fitting,
        gridMinColumnWidth: px(minColumnWidthPx),
        gap: px(gapPx),
        width: pct(100),
        flexShrink: 0,
        ...(paddingPx !== undefined ? { padding: insets(paddingPx) } : {}),
      },
    },
    style,
  );
  const measure: BoxProps['onLayout'] = (size) => {
    setWidth(size.width);
    onLayout?.(size);
  };
  return renderScrollableBox(
    { ...rest, style: merged, dataKind: 'grid', onLayout: counts ? measure : onLayout },
    ctx,
  );
}
