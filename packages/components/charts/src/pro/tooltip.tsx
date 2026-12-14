/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { Box, Row, Stack, Text, composeStyles } from '@kgx/ui';
import { parseColorInput } from '@kgx/theme-mizu';
import type { ChartTooltipPayload, ChartTooltipRow } from '../core/types.js';
import { ChartTooltipOverlay } from '../render/tooltip.js';

export interface ChartTooltipProps {
  readonly tooltip?: ChartTooltipPayload | null;
  readonly containerWidth?: number;
  readonly containerHeight?: number;
  readonly title?: string;
  readonly subtitle?: string;
  readonly rows?: readonly ChartTooltipRow[];
  readonly footer?: string;
  readonly formatter?: (value: string, label: string) => string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function ChartTooltipRoot({
  tooltip,
  containerWidth = 320,
  containerHeight = 200,
  title,
  subtitle,
  rows,
  footer,
  formatter,
  className,
  style,
  children,
}: ChartTooltipProps): React.ReactElement | null {
  if (tooltip && !children && !title && !rows) {
    return (
      <ChartTooltipOverlay
        tooltip={tooltip}
        containerWidth={containerWidth}
        containerHeight={containerHeight}
      />
    );
  }

  const effectiveTitle = title ?? tooltip?.title;
  const effectiveSubtitle = subtitle ?? tooltip?.subtitle;
  const effectiveRows = rows ?? tooltip?.rows ?? [];
  const effectiveFooter = footer ?? tooltip?.footer;

  if (!children && !effectiveTitle && effectiveRows.length === 0) {
    return null;
  }

  return (
    <Box
      role="status"
      className={className}
      dataKind="chart-tooltip"
      style={composeStyles(
        {
          layout: {
            padding: insets(8, 10),
            minWidth: px(150),
            display: 'flex',
            direction: 'column',
            gap: px(4),
          },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(10),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      {children ?? (
        <>
          {(effectiveTitle || effectiveSubtitle) && (
            <ChartTooltipHeader title={effectiveTitle} subtitle={effectiveSubtitle} />
          )}
          <Stack gapPx={3}>
            {effectiveRows.map((row) => (
              <ChartTooltipRowView
                key={row.label}
                label={row.label}
                value={formatter ? formatter(row.value, row.label) : row.value}
                color={row.color}
                secondary={row.secondary}
              />
            ))}
          </Stack>
          {effectiveFooter && (
            <Text size={11} tone="muted">
              {effectiveFooter}
            </Text>
          )}
        </>
      )}
    </Box>
  );
}

function ChartTooltipHeader({
  title,
  subtitle,
}: {
  readonly title?: string;
  readonly subtitle?: string;
}): React.ReactElement {
  return (
    <Stack gapPx={1}>
      {title && (
        <Text size={12} weight={600}>
          {title}
        </Text>
      )}
      {subtitle && (
        <Text size={11} tone="muted">
          {subtitle}
        </Text>
      )}
    </Stack>
  );
}

function ChartTooltipRowView({
  label,
  value,
  color: dotColor,
  secondary,
}: {
  readonly label: string;
  readonly value: string;
  readonly color?: string;
  readonly secondary?: string;
}): React.ReactElement {
  return (
    <Row justify="between" align="center" gapPx={10} style={{ layout: { width: pct(100) } }}>
      <Row gapPx={6} align="center">
        <Box
          style={{
            layout: { width: px(8), height: px(8) },
            material: new SolidMaterial(parseColorInput(dotColor, colorToken('accent'))),
            corners: corners(999, 'round'),
          }}
        />
        <Text size={12} tone="secondary">
          {label}
        </Text>
      </Row>
      <Row gapPx={4} align="center">
        <Text size={12} weight={600}>
          {value}
        </Text>
        {secondary && (
          <Text size={11} tone="muted">
            {secondary}
          </Text>
        )}
      </Row>
    </Row>
  );
}

export const ChartTooltip = Object.assign(ChartTooltipRoot, {
  Header: ChartTooltipHeader,
  Row: ChartTooltipRowView,
  Content: Stack,
  Overlay: ChartTooltipOverlay,
});
