/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import {
  AreaMark,
  BarMark,
  Chart,
  LineMark,
  Plot,
  PointMark,
  RectangleMark,
  RuleMark,
  SectorMark,
} from '../src/index.js';

describe('Declarative mark chart components over @kgx/charts', () => {
  it('renders cartesian multi-mark Chart and SectorMark donut Chart via KgxChart', () => {
    const series = [
      { month: 'Jan', val: 30, target: 25 },
      { month: 'Feb', val: 45, target: 35 },
    ];
    const slices = [
      { label: 'Alpha', angle: 60 },
      { label: 'Beta', angle: 40 },
    ];

    const cartesianHtml = renderToStaticMarkup(
      <KgxUiProvider design={mizu} mode="dark">
        <Chart data={series} x="month" height={200} unit="ms">
          <AreaMark x="month" y="val" label="Latency" />
          <BarMark x="month" y="target" label="Baseline" />
          <LineMark x="month" y="val" label="P95" />
          <Plot>
            <PointMark x="month" y="target" label="Target" />
            <RectangleMark x="month" y="val" label="Interval" />
          </Plot>
          <RuleMark yValue={40} label="SLO" />
        </Chart>
      </KgxUiProvider>,
    );

    expect(cartesianHtml).toContain('data-kgx-kind="composed-chart"');
    expect(cartesianHtml).toContain('data-kgx-kind="canvas"');
    expect(cartesianHtml).toContain('Latency');
    expect(cartesianHtml).toContain('Baseline');
    expect(cartesianHtml).toContain('SLO');

    const sectorHtml = renderToStaticMarkup(
      <KgxUiProvider design={mizu} mode="light">
        <Chart data={slices} height={200}>
          {(item) => (
            <SectorMark
              key={item.label}
              angle={item.angle}
              label={item.label}
              innerRadiusRatio={0.5}
            />
          )}
        </Chart>
      </KgxUiProvider>,
    );

    expect(sectorHtml).toContain('data-kgx-kind="pie-chart"');
    expect(sectorHtml).toContain('Alpha');
    expect(sectorHtml).toContain('Beta');
  });
});
