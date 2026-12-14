/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, px, type UiStyleSpec } from '@kgx/ir';
import { Box, composeStyles } from '@kgx/ui';
import type {
  ChartCircularInput,
  ChartCircularRing,
  ChartColorInput,
  ChartRadarSeries,
  ChartRadialRing,
  ChartSliceItem,
  ChartThemeOverrides,
  ChartTooltipPayload,
} from '../core/types.js';
import { KgxChart } from '../kgx-chart.js';
import type { ChartDatumRecord } from './cartesian.js';

export interface PieProChartProps {
  readonly id?: string;
  readonly data?: readonly ChartSliceItem[];
  readonly rings?: readonly ChartCircularRing[];
  readonly variant?: 'pie' | 'donut';
  readonly innerRadiusRatio?: number;
  readonly padAngleDeg?: number;
  readonly centerLabel?: string;
  readonly centerValue?: string;
  readonly showSliceLabels?: boolean;
  readonly showLegend?: boolean;
  readonly interactive?: boolean;
  readonly unit?: string;
  readonly colors?: ChartThemeOverrides;
  readonly width?: number;
  readonly height?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onHoverChange?: (tooltip: ChartTooltipPayload | null, index: number | null) => void;
}

export function PieChart({
  id,
  data = [],
  rings,
  variant,
  innerRadiusRatio,
  padAngleDeg,
  centerLabel,
  centerValue,
  showSliceLabels,
  showLegend = true,
  interactive = true,
  unit,
  colors,
  width,
  height = 240,
  className,
  style,
  onHoverChange,
}: PieProChartProps): React.ReactElement {
  const circular: ChartCircularInput = React.useMemo(() => {
    if (rings && rings.length > 0) {
      return { rings, unit };
    }
    return {
      items: data,
      unit,
      innerRadiusRatio: innerRadiusRatio ?? (variant === 'donut' ? 0.62 : 0),
      padAngleDeg,
      centerLabel,
      centerValue,
      showSliceLabels,
    };
  }, [
    rings,
    data,
    unit,
    innerRadiusRatio,
    variant,
    padAngleDeg,
    centerLabel,
    centerValue,
    showSliceLabels,
  ]);

  const kind =
    variant === 'donut' || (innerRadiusRatio ?? 0) > 0 || (rings?.length ?? 0) > 0
      ? 'donut'
      : 'pie';

  return (
    <Box
      className={className}
      dataKind="pie-chart"
      style={composeStyles({ layout: { width: pct(100), height: px(height) } }, style)}
    >
      <KgxChart
        id={id}
        kind={kind}
        circular={circular}
        showLegend={showLegend}
        interactive={interactive}
        colors={colors}
        width={width}
        height={height}
        onHoverChange={onHoverChange}
      />
    </Box>
  );
}

export interface RadarProChartProps {
  readonly id?: string;
  readonly data?: readonly ChartDatumRecord[];
  readonly axes?: readonly string[];
  readonly index?: string;
  readonly series?: readonly (
    | ChartRadarSeries
    | { readonly key: string; readonly name?: string; readonly color?: ChartColorInput }
  )[];
  readonly categories?: readonly string[];
  readonly max?: number;
  readonly rings?: number;
  readonly showLegend?: boolean;
  readonly interactive?: boolean;
  readonly unit?: string;
  readonly colors?: ChartThemeOverrides;
  readonly width?: number;
  readonly height?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onHoverChange?: (tooltip: ChartTooltipPayload | null, index: number | null) => void;
}

export function RadarChart({
  id,
  data = [],
  axes: explicitAxes,
  index = 'axis',
  series: explicitSeries,
  categories,
  max,
  rings,
  showLegend = true,
  interactive = true,
  unit,
  colors,
  width,
  height = 240,
  className,
  style,
  onHoverChange,
}: RadarProChartProps): React.ReactElement {
  const axes = explicitAxes ?? data.map((row, idx) => String(row[index] ?? row.label ?? idx + 1));
  const radarSeries: readonly ChartRadarSeries[] = React.useMemo(() => {
    if (explicitSeries && explicitSeries.length > 0 && 'values' in explicitSeries[0]!) {
      return explicitSeries as readonly ChartRadarSeries[];
    }
    const keys =
      explicitSeries?.map((s) => ({
        key: 'key' in s ? s.key : s.id,
        name: s.name,
        color: s.color,
      })) ?? (categories ?? ['value']).map((key) => ({ key, name: key, color: undefined }));

    return keys.map((cfg) => ({
      id: cfg.key,
      name: cfg.name ?? cfg.key,
      color: cfg.color,
      values: data.map((row) => {
        const val = row[cfg.key];
        return typeof val === 'number' && Number.isFinite(val) ? val : 0;
      }),
    }));
  }, [explicitSeries, categories, data]);

  return (
    <Box
      className={className}
      dataKind="radar-chart"
      style={composeStyles({ layout: { width: pct(100), height: px(height) } }, style)}
    >
      <KgxChart
        id={id}
        kind="radar"
        radar={{ axes, series: radarSeries, max, rings, unit }}
        showLegend={showLegend}
        interactive={interactive}
        colors={colors}
        width={width}
        height={height}
        onHoverChange={onHoverChange}
      />
    </Box>
  );
}

export interface RadialProChartProps {
  readonly id?: string;
  readonly rings?: readonly ChartRadialRing[];
  readonly data?: readonly ChartRadialRing[];
  readonly layout?: 'arc' | 'full';
  readonly centerLabel?: string;
  readonly centerValue?: string;
  readonly showLegend?: boolean;
  readonly interactive?: boolean;
  readonly colors?: ChartThemeOverrides;
  readonly width?: number;
  readonly height?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onHoverChange?: (tooltip: ChartTooltipPayload | null, index: number | null) => void;
}

export function RadialChart({
  id,
  rings,
  data = [],
  layout = 'full',
  centerLabel,
  centerValue,
  showLegend = true,
  interactive = true,
  colors,
  width,
  height = 240,
  className,
  style,
  onHoverChange,
}: RadialProChartProps): React.ReactElement {
  return (
    <Box
      className={className}
      dataKind="radial-chart"
      style={composeStyles({ layout: { width: pct(100), height: px(height) } }, style)}
    >
      <KgxChart
        id={id}
        kind="radial"
        radial={{ rings: rings ?? data, layout, centerLabel, centerValue }}
        showLegend={showLegend}
        interactive={interactive}
        colors={colors}
        width={width}
        height={height}
        onHoverChange={onHoverChange}
      />
    </Box>
  );
}
