/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import {
  AreaChart,
  BarChart,
  ChartTooltip,
  ComposedChart,
  KPI,
  KPIGroup,
  LineChart,
  PieChart,
  RadarChart,
  RadialChart,
  Widget,
} from '../src/index.js';

const DATA = [
  { label: 'Mon', cpu: 25, mem: 50 },
  { label: 'Tue', cpu: 45, mem: 62 },
  { label: 'Wed', cpu: 38, mem: 58 },
];

describe('Pro chart wrappers, KPI, KPIGroup, and Widget', () => {
  it('renders cartesian, pie/nested rings, radar, radial, and tooltip wrappers across themes', () => {
    for (const mode of ['light', 'dark'] as const) {
      const markup = renderToStaticMarkup(
        <KgxUiProvider design={mizu} mode={mode}>
          <div>
            <AreaChart data={DATA} index="label" categories={['cpu', 'mem']} />
            <BarChart data={DATA} index="label" categories={['cpu']} />
            <LineChart data={DATA} index="label" categories={['cpu', 'mem']} />
            <ComposedChart
              data={DATA}
              index="label"
              series={[
                { key: 'cpu', type: 'bar', name: 'CPU' },
                { key: 'mem', type: 'line', name: 'Memory' },
              ]}
            />
            <PieChart
              rings={[
                {
                  id: 'inner',
                  items: [
                    { id: 'a', label: 'A', value: 40 },
                    { id: 'b', label: 'B', value: 60 },
                  ],
                },
                {
                  id: 'outer',
                  items: [
                    { id: 'a', label: 'A', value: 70 },
                    { id: 'b', label: 'B', value: 30 },
                  ],
                },
              ]}
            />
            <RadarChart
              data={[
                { axis: 'Perf', v: 90 },
                { axis: 'A11y', v: 85 },
                { axis: 'Theme', v: 95 },
              ]}
              categories={['v']}
            />
            <RadialChart rings={[{ id: 'r1', label: 'SLO', value: 94, max: 100 }]} />
            <ChartTooltip title="Tue" rows={[{ label: 'CPU', value: '45%', color: '#3b82f6' }]} />
          </div>
        </KgxUiProvider>,
      );

      expect(markup).toContain('data-kgx-kind="area-chart"');
      expect(markup).toContain('data-kgx-kind="bar-chart"');
      expect(markup).toContain('data-kgx-kind="line-chart"');
      expect(markup).toContain('data-kgx-kind="composed-chart"');
      expect(markup).toContain('data-kgx-kind="pie-chart"');
      expect(markup).toContain('data-kgx-kind="radar-chart"');
      expect(markup).toContain('data-kgx-kind="radial-chart"');
      expect(markup).toContain('data-kgx-kind="chart-tooltip"');
      expect(markup).toContain('data-kgx-kind="canvas"');
      expect(markup).toContain('Nested donut chart');
      expect(markup).toContain('Radar chart with 3 axes');
      expect(markup).toContain('Radial gauge showing SLO 94%');
    }
  });

  it('renders KPI, KPIGroup, and Widget normal, loading, and error states', () => {
    const okMarkup = renderToStaticMarkup(
      <KgxUiProvider mode="light">
        <Widget title="Cluster Health" subtitle="Live nodes">
          <KPIGroup>
            <KPI
              title="Requests"
              value={12500}
              unit="req/s"
              change={9.5}
              sparkline={[10, 14, 18]}
            />
            <KPI
              title="Errors"
              value="0.02%"
              change={-0.1}
              trend="up"
              progress={98}
              progressLabel="SLO"
            />
          </KPIGroup>
        </Widget>
      </KgxUiProvider>,
    );
    expect(okMarkup).toContain('Cluster Health');
    expect(okMarkup).toContain('12,500');
    expect(okMarkup).toContain('+9.5%');
    expect(okMarkup).toContain('SLO');

    const loadingMarkup = renderToStaticMarkup(
      <KgxUiProvider mode="dark">
        <Widget title="Sync" isLoading />
      </KgxUiProvider>,
    );
    expect(loadingMarkup).toContain('Loading widget');

    const errorMarkup = renderToStaticMarkup(
      <KgxUiProvider mode="dark">
        <Widget title="Sync" error="Stream disconnected" />
      </KgxUiProvider>,
    );
    expect(errorMarkup).toContain('Stream disconnected');
  });
});
