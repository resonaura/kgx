/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, px, SolidMaterial, transparentColor, type UiStyleSpec } from '@kgx/ir';
import type { HostBounds } from '@kgx/host';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { Box, Grid, ScrollView } from '../elements.js';
import { HStack, VStack, type HorizontalAlignment, type VerticalAlignment } from './stacks.js';

/** Scrollable vertical stack equivalent to `LazyVStack`. */
export function LazyVStack({
  alignment = 'leading',
  spacing = 8,
  maxHeight,
  className,
  style,
  children,
}: {
  readonly alignment?: HorizontalAlignment;
  readonly spacing?: number;
  readonly maxHeight?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <ScrollView
      className={className}
      style={composeStyles(
        { layout: { width: pct(100), ...(maxHeight ? { maxHeight: px(maxHeight) } : {}) } },
        style,
      )}
    >
      <VStack alignment={alignment} spacing={spacing}>
        {children}
      </VStack>
    </ScrollView>
  );
}

/** Scrollable horizontal row stack equivalent to `LazyHStack`. */
export function LazyHStack({
  alignment = 'center',
  spacing = 8,
  className,
  style,
  children,
}: {
  readonly alignment?: VerticalAlignment;
  readonly spacing?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <ScrollView
      className={className}
      style={composeStyles(
        { layout: { width: pct(100), overflowX: 'auto', overflowY: 'hidden' } },
        style,
      )}
    >
      <HStack alignment={alignment} spacing={spacing}>
        {children}
      </HStack>
    </ScrollView>
  );
}

export interface GridItemSpec {
  readonly kind: 'fixed' | 'flexible' | 'adaptive';
  readonly size?: number;
  readonly min?: number;
  readonly spacing?: number;
}

/** Multi-column grid computing adaptive or fixed track counts over `@kgx/ui` `Grid`. */
export function LazyVGrid({
  columns,
  spacing = 10,
  className,
  style,
  children,
}: {
  readonly columns: readonly GridItemSpec[] | number;
  readonly spacing?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const [width, setWidth] = React.useState(0);
  const trackCount = React.useMemo(() => {
    if (typeof columns === 'number') return Math.max(1, columns);
    const adaptive = columns.find((c) => c.kind === 'adaptive');
    if (adaptive && width > 0) {
      const min = adaptive.min ?? adaptive.size ?? 140;
      return Math.max(1, Math.floor((width + spacing) / (min + spacing)));
    }
    return Math.max(1, columns.length);
  }, [columns, spacing, width]);

  return (
    <Box
      onBoundsChange={(b: HostBounds) => {
        if (b.width > 0 && b.width !== width) setWidth(b.width);
      }}
      style={composeStyles({ layout: { width: pct(100) } }, style)}
      className={className}
    >
      <Grid columns={trackCount} gapPx={spacing}>
        {children}
      </Grid>
    </Box>
  );
}

/** Horizontal multi-row grid arranging children into fixed track rows inside a horizontal container. */
export function LazyHGrid({
  rows,
  spacing = 10,
  className,
  style,
  children,
}: {
  readonly rows: readonly GridItemSpec[] | number;
  readonly spacing?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const rowCount = typeof rows === 'number' ? Math.max(1, rows) : Math.max(1, rows.length);
  const items = React.Children.toArray(children);
  const columnsNeeded = Math.max(1, Math.ceil(items.length / rowCount));
  return (
    <ScrollView
      className={className}
      style={composeStyles(
        { layout: { width: pct(100), overflowX: 'auto', overflowY: 'hidden' } },
        style,
      )}
    >
      <Grid columns={columnsNeeded} gapPx={spacing}>
        {items}
      </Grid>
    </ScrollView>
  );
}

/** Adaptive container selecting the first child variant expected to fit within measured container width. */
export function ViewThatFits({
  minWidths,
  idealSizes,
  className,
  style,
  children,
}: {
  /** Minimum width thresholds matching each child order (`undefined` falls back to last child when narrow). */
  readonly minWidths?: readonly number[];
  readonly idealSizes?: readonly number[];
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const [measuredWidth, setMeasuredWidth] = React.useState(0);
  const available = measuredWidth > 0 ? measuredWidth : viewport.width;
  const candidates = React.Children.toArray(children);
  const thresholds = minWidths ?? idealSizes;

  let chosen = candidates[candidates.length - 1] ?? null;
  if (candidates.length > 0) {
    for (let i = 0; i < candidates.length; i++) {
      const req = thresholds?.[i];
      if (req === undefined || available >= req) {
        chosen = candidates[i];
        break;
      }
    }
  }

  return (
    <Box
      className={className}
      dataKind="view-that-fits"
      onBoundsChange={(b: HostBounds) => {
        if (b.width > 0 && b.width !== measuredWidth) setMeasuredWidth(b.width);
      }}
      style={composeStyles(
        { layout: { width: pct(100) }, material: new SolidMaterial(transparentColor) },
        style,
      )}
    >
      {chosen}
    </Box>
  );
}
