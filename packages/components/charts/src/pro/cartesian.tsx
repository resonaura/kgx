/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { pct, px, type UiStyleSpec } from '@kgx/ir';
import { Box, composeStyles } from '@kgx/ui';
import type {
  ChartBarSeries,
  ChartCartesianSeries,
  ChartColorInput,
  ChartCurveType,
  ChartThemeOverrides,
  ChartTooltipPayload,
} from '../core/types.js';
import { KgxChart } from '../kgx-chart.js';
import { ChartTooltip } from './tooltip.js';

export type ChartDatumRecord = Readonly<Record<string, unknown>>;

export interface CartesianSeriesConfig {
  readonly id?: string;
  readonly key: string;
  readonly name?: string;
  readonly label?: string;
  readonly color?: ChartColorInput;
  readonly fillOpacity?: number;
  readonly dashed?: boolean;
  readonly type?: 'line' | 'area' | 'bar' | 'scatter';
  readonly curve?: ChartCurveType;
  readonly strokeWidth?: number;
}

export interface CartesianProChartProps {
  readonly id?: string;
  readonly data?: readonly ChartDatumRecord[];
  readonly series?: readonly (CartesianSeriesConfig | ChartCartesianSeries)[];
  readonly categories?: readonly string[];
  readonly index?: string;
  readonly xKey?: string;
  readonly stacked?: boolean;
  readonly curve?: ChartCurveType;
  readonly showGrid?: boolean;
  readonly showLegend?: boolean;
  readonly interactive?: boolean;
  readonly unit?: string;
  readonly precision?: number;
  readonly colors?: ChartThemeOverrides;
  readonly width?: number;
  readonly height?: number;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onHoverChange?: (tooltip: ChartTooltipPayload | null, index: number | null) => void;
}

function isCartesianSeries(
  item: CartesianSeriesConfig | ChartCartesianSeries,
): item is ChartCartesianSeries {
  return 'data' in item && Array.isArray(item.data);
}

function buildCartesianSeries(
  props: CartesianProChartProps,
  defaultType: 'line' | 'area' | 'bar',
): readonly ChartCartesianSeries[] {
  const rows = props.data ?? [];
  const xKey = props.xKey ?? props.index ?? 'x';

  if (props.series && props.series.length > 0 && props.series.every(isCartesianSeries)) {
    return props.series;
  }

  const configs: readonly CartesianSeriesConfig[] =
    props.series && props.series.length > 0
      ? (props.series as readonly CartesianSeriesConfig[])
      : (props.categories ?? ['value']).map((k) => ({ key: k, name: k }));

  return configs.map((cfg) => ({
    id: cfg.id ?? cfg.key,
    name: cfg.name ?? cfg.label ?? cfg.key,
    type: cfg.type ?? defaultType,
    color: cfg.color,
    fillOpacity: cfg.fillOpacity,
    dashed: cfg.dashed,
    curve: cfg.curve ?? props.curve ?? 'smooth',
    strokeWidth: cfg.strokeWidth,
    stacked: props.stacked,
    data: rows.map((row, i) => {
      const rawX = row[xKey];
      const rawY = row[cfg.key];
      const xVal = typeof rawX === 'number' && Number.isFinite(rawX) ? rawX : i;
      const yVal = typeof rawY === 'number' && Number.isFinite(rawY) ? rawY : null;
      return {
        x: xVal,
        y: yVal,
        label: rawX !== undefined ? String(rawX) : String(i + 1),
      };
    }),
  }));
}

export function AreaChart(props: CartesianProChartProps): React.ReactElement {
  const series = React.useMemo(() => buildCartesianSeries(props, 'area'), [props]);
  return (
    <Box
      className={props.className}
      dataKind="area-chart"
      style={composeStyles(
        { layout: { width: pct(100), height: px(props.height ?? 240) } },
        props.style,
      )}
    >
      <KgxChart
        id={props.id}
        kind="area"
        series={series}
        stacked={props.stacked}
        showGrid={props.showGrid}
        showLegend={props.showLegend}
        interactive={props.interactive}
        unit={props.unit}
        precision={props.precision}
        colors={props.colors}
        width={props.width}
        height={props.height ?? 240}
        onHoverChange={props.onHoverChange}
      />
    </Box>
  );
}

export function LineChart(props: CartesianProChartProps): React.ReactElement {
  const series = React.useMemo(() => buildCartesianSeries(props, 'line'), [props]);
  return (
    <Box
      className={props.className}
      dataKind="line-chart"
      style={composeStyles(
        { layout: { width: pct(100), height: px(props.height ?? 240) } },
        props.style,
      )}
    >
      <KgxChart
        id={props.id}
        kind="line"
        series={series}
        showGrid={props.showGrid}
        showLegend={props.showLegend}
        interactive={props.interactive}
        unit={props.unit}
        precision={props.precision}
        colors={props.colors}
        width={props.width}
        height={props.height ?? 240}
        onHoverChange={props.onHoverChange}
      />
    </Box>
  );
}

export interface BarProChartProps extends CartesianProChartProps {
  readonly orientation?: 'vertical' | 'horizontal';
  readonly barRadiusPx?: number;
  readonly showValues?: boolean;
}

export function BarChart(props: BarProChartProps): React.ReactElement {
  const rows = props.data ?? [];
  const xKey = props.xKey ?? props.index ?? 'label';
  const categories = rows.map((r, i) => String(r[xKey] ?? r.x ?? i + 1));
  const seriesConfigs: readonly CartesianSeriesConfig[] =
    props.series && props.series.length > 0
      ? (props.series as readonly CartesianSeriesConfig[])
      : (props.categories ?? ['value']).map((k) => ({ key: k, name: k }));

  const barSeries: readonly ChartBarSeries[] = seriesConfigs.map((cfg) => ({
    id: cfg.id ?? cfg.key,
    name: cfg.name ?? cfg.label ?? cfg.key,
    color: cfg.color,
    values: rows.map((r) => {
      const val = r[cfg.key];
      return typeof val === 'number' && Number.isFinite(val) ? val : null;
    }),
  }));

  return (
    <Box
      className={props.className}
      dataKind="bar-chart"
      style={composeStyles(
        { layout: { width: pct(100), height: px(props.height ?? 240) } },
        props.style,
      )}
    >
      <KgxChart
        id={props.id}
        kind="bar"
        bar={{
          categories,
          series: barSeries,
          orientation: props.orientation,
          stacked: props.stacked,
          barRadiusPx: props.barRadiusPx,
          showValues: props.showValues,
        }}
        showGrid={props.showGrid}
        showLegend={props.showLegend}
        interactive={props.interactive}
        unit={props.unit}
        precision={props.precision}
        colors={props.colors}
        width={props.width}
        height={props.height ?? 240}
        onHoverChange={props.onHoverChange}
      />
    </Box>
  );
}

export function ComposedChart(props: CartesianProChartProps): React.ReactElement {
  const series = React.useMemo(() => buildCartesianSeries(props, 'line'), [props]);
  return (
    <Box
      className={props.className}
      dataKind="composed-chart"
      style={composeStyles(
        { layout: { width: pct(100), height: px(props.height ?? 240) } },
        props.style,
      )}
    >
      <KgxChart
        id={props.id}
        kind="mixed"
        series={series}
        stacked={props.stacked}
        showGrid={props.showGrid}
        showLegend={props.showLegend}
        interactive={props.interactive}
        unit={props.unit}
        precision={props.precision}
        colors={props.colors}
        width={props.width}
        height={props.height ?? 240}
        onHoverChange={props.onHoverChange}
      />
    </Box>
  );
}

export { ChartTooltip as CartesianTooltip };
