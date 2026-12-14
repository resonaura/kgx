/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { UiStyleSpec } from '@kgx/ir';
import type { ChartColorInput, ChartCurveType, ChartSliceItem } from '../core/types.js';
import {
  ComposedChart,
  type CartesianSeriesConfig,
  type ChartDatumRecord,
} from '../pro/cartesian.js';
import { PieChart } from '../pro/circular-radar.js';

export interface PlottableMarkProps {
  /** Field key on `Chart`'s `data` items for the X category/dimension. */
  readonly x?: string;
  /** Field key on `Chart`'s `data` items for the numeric Y value. */
  readonly y?: string;
  /** Explicit point X value when mapping items individually (`data` omitted). */
  readonly xValue?: string | number;
  /** Explicit point Y value when mapping items individually. */
  readonly yValue?: number;
  /** Series key/label grouping points across rows or distinguishing multiple series. */
  readonly series?: string;
  readonly label?: string;
  readonly color?: ChartColorInput;
  readonly curve?: ChartCurveType;
  readonly fillOpacity?: number;
  readonly strokeWidth?: number;
}

export interface RuleMarkProps {
  readonly yValue: number;
  readonly label?: string;
  readonly color?: ChartColorInput;
}

export interface SectorMarkProps {
  readonly angle: number;
  readonly label: string;
  readonly id?: string;
  readonly innerRadiusRatio?: number;
  readonly angularInset?: number;
  readonly color?: ChartColorInput;
}

export function BarMark(_props: PlottableMarkProps): React.ReactElement | null {
  return null;
}

export function LineMark(_props: PlottableMarkProps): React.ReactElement | null {
  return null;
}

export function AreaMark(_props: PlottableMarkProps): React.ReactElement | null {
  return null;
}

export function PointMark(_props: PlottableMarkProps): React.ReactElement | null {
  return null;
}

export function RuleMark(_props: RuleMarkProps): React.ReactElement | null {
  return null;
}

export interface RectangleMarkProps extends PlottableMarkProps {
  readonly xStart?: string | number;
  readonly xEnd?: string | number;
  readonly yStart?: number;
  readonly yEnd?: number;
}

export function RectangleMark(_props: RectangleMarkProps): React.ReactElement | null {
  return null;
}

/** Grouping container for declarative chart marks inside `<Chart>`. */
export function Plot({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return <>{children}</>;
}

export function SectorMark(_props: SectorMarkProps): React.ReactElement | null {
  return null;
}

interface CollectedMarks {
  readonly sectors: ChartSliceItem[];
  readonly sectorInnerRatio?: number;
  readonly fieldSeries: CartesianSeriesConfig[];
  readonly indexField?: string;
  readonly pointRows: Map<string | number, Record<string, unknown>>;
  readonly pointSeries: Map<string, CartesianSeriesConfig>;
  readonly rules: RuleMarkProps[];
}

function collectNodes(nodes: React.ReactNode, acc: CollectedMarks): void {
  for (const child of React.Children.toArray(nodes)) {
    if (!React.isValidElement(child)) continue;
    if (child.type === React.Fragment || child.type === Plot) {
      collectNodes((child.props as { readonly children?: React.ReactNode }).children, acc);
      continue;
    }
    if (child.type === SectorMark) {
      const p = child.props as SectorMarkProps;
      acc.sectors.push({
        id: p.id ?? p.label,
        label: p.label,
        value: p.angle,
        color: p.color,
      });
      continue;
    }
    if (child.type === RuleMark) {
      acc.rules.push(child.props as RuleMarkProps);
      continue;
    }
    const markType: CartesianSeriesConfig['type'] | null =
      child.type === BarMark || child.type === RectangleMark
        ? 'bar'
        : child.type === LineMark
          ? 'line'
          : child.type === AreaMark
            ? 'area'
            : child.type === PointMark
              ? 'scatter'
              : null;
    if (!markType) continue;

    const p = child.props as RectangleMarkProps;
    const xVal = p.xValue ?? p.xStart;
    const yVal = p.yValue ?? p.yEnd ?? p.yStart;
    if (xVal !== undefined && yVal !== undefined) {
      const sKey = p.series ?? p.label ?? markType;
      const rowKey = xVal;
      const existing = acc.pointRows.get(rowKey) ?? { x: rowKey };
      existing[sKey] = yVal;
      acc.pointRows.set(rowKey, existing);
      if (!acc.pointSeries.has(sKey)) {
        acc.pointSeries.set(sKey, {
          key: sKey,
          name: p.label ?? p.series ?? sKey,
          type: markType,
          color: p.color,
          curve: p.curve,
          fillOpacity: p.fillOpacity,
          strokeWidth: p.strokeWidth,
        });
      }
    } else if (p.y) {
      acc.fieldSeries.push({
        key: p.y,
        name: p.label ?? p.series ?? p.y,
        type: markType,
        color: p.color,
        curve: p.curve,
        fillOpacity: p.fillOpacity,
        strokeWidth: p.strokeWidth,
      });
    }
  }
}

export interface DeclarativeChartProps<T extends object = ChartDatumRecord> {
  readonly id?: string;
  readonly data?: readonly T[];
  readonly x?: string;
  readonly height?: number;
  readonly stacked?: boolean;
  readonly showGrid?: boolean;
  readonly showLegend?: boolean;
  readonly interactive?: boolean;
  readonly unit?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode | ((item: T, index: number) => React.ReactNode);
}

/**
 * Declarative mark-based chart composing `ComposedChart` and `PieChart` directly on `@kgx/charts`.
 */
export function Chart<T extends object = ChartDatumRecord>({
  id,
  data = [],
  x,
  height = 240,
  stacked = false,
  showGrid = true,
  showLegend = true,
  interactive = true,
  unit,
  className,
  style,
  children,
}: DeclarativeChartProps<T>): React.ReactElement {
  const renderedChildren =
    typeof children === 'function' ? data.map((item, i) => children(item, i)) : children;

  const acc: CollectedMarks = {
    sectors: [],
    fieldSeries: [],
    indexField: x,
    pointRows: new Map(),
    pointSeries: new Map(),
    rules: [],
  };
  collectNodes(renderedChildren, acc);

  // Detect any `x` prop passed directly on a field-based mark if `Chart.x` wasn't set.
  let inferredX = x;
  if (!inferredX) {
    for (const child of React.Children.toArray(renderedChildren)) {
      if (React.isValidElement(child)) {
        const markX = (child.props as Partial<PlottableMarkProps>).x;
        if (markX) {
          inferredX = markX;
          break;
        }
      }
    }
  }

  if (acc.sectors.length > 0) {
    let innerRatio: number | undefined;
    for (const child of React.Children.toArray(renderedChildren)) {
      if (React.isValidElement(child) && child.type === SectorMark) {
        const ratio = (child.props as SectorMarkProps).innerRadiusRatio;
        if (ratio !== undefined) {
          innerRatio = ratio;
          break;
        }
      }
    }
    return (
      <PieChart
        id={id}
        data={acc.sectors}
        variant={innerRatio && innerRatio > 0 ? 'donut' : 'pie'}
        innerRadiusRatio={innerRatio}
        height={height}
        showLegend={showLegend}
        interactive={interactive}
        unit={unit}
        className={className}
        style={style}
      />
    );
  }

  const baseData: ChartDatumRecord[] =
    acc.pointRows.size > 0
      ? Array.from(acc.pointRows.values())
      : data.map((row): ChartDatumRecord => Object.fromEntries(Object.entries(row)));

  const baseSeries: CartesianSeriesConfig[] =
    acc.pointSeries.size > 0 ? Array.from(acc.pointSeries.values()) : [...acc.fieldSeries];

  const mergedData =
    acc.rules.length > 0
      ? baseData.map((row) => {
          const next: Record<string, unknown> = { ...row };
          acc.rules.forEach((rule, idx) => {
            next[`__rule_${idx}`] = rule.yValue;
          });
          return next;
        })
      : baseData;

  const mergedSeries: CartesianSeriesConfig[] = [
    ...baseSeries,
    ...acc.rules.map((rule, idx): CartesianSeriesConfig => ({
      key: `__rule_${idx}`,
      name: rule.label ?? 'Threshold',
      type: 'line',
      dashed: true,
      color: rule.color,
      strokeWidth: 1.5,
    })),
  ];

  const resolvedIndex =
    acc.pointRows.size > 0
      ? 'x'
      : (inferredX ??
        (mergedData[0]
          ? Object.keys(mergedData[0]).find((k) => typeof mergedData[0][k] === 'string')
          : 'x') ??
        'x');

  return (
    <ComposedChart
      id={id}
      data={mergedData}
      index={resolvedIndex}
      series={mergedSeries}
      stacked={stacked}
      showGrid={showGrid}
      showLegend={showLegend}
      interactive={interactive}
      unit={unit}
      height={height}
      className={className}
      style={style}
    />
  );
}
