/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { Box, useKgxUi, VectorGraphic } from '@kgx/ui';
import { areaPath, linePath, runsOf, type Frame } from '../model/graph.js';
import { pressureOf, type Moment, type Pressure } from '../model/derive.js';
import { MOMENTS } from '../session.js';

export type ColorToken = Parameters<typeof colorToken>[0];

/** The person knows them by these: blue for programs, red for the system. */
export const USER_COLOR = 'hueBlue';
export const SYSTEM_COLOR = 'hueRed';

export interface Series {
  readonly values: readonly number[];
  readonly color: ColorToken;
  /** What it stands on, for one that is drawn above another. */
  readonly under?: readonly number[];
}

export interface Drawn {
  readonly d: string;
  readonly color: ColorToken;
  readonly kind: 'line' | 'area';
}

export function drawSeries(series: readonly Series[], max: number, frame: Frame): readonly Drawn[] {
  return series.flatMap(({ values, color, under }): readonly Drawn[] => [
    { d: areaPath(values, max, frame, under), color, kind: 'area' },
    { d: linePath(values, max, frame), color, kind: 'line' },
  ]);
}

const PRESSURE: Readonly<Record<Pressure, ColorToken>> = {
  normal: 'hueGreen',
  warning: 'hueYellow',
  critical: 'hueRed',
};
export const pressureColor = (value: number): ColorToken => PRESSURE[pressureOf(value)];

/** The pressure of the memory changes its colour along the way. */
export function drawPressure(values: readonly number[], frame: Frame): readonly Drawn[] {
  const shown = values.slice(-frame.slots);
  const step = frame.width / Math.max(1, frame.slots - 1);
  return runsOf(shown, pressureOf).flatMap(({ kind, from, to }) => {
    // The run ends where the next one begins, as far from the right side as it is old.
    const width = frame.width - (shown.length - 1 - to) * step;
    const slots = Math.max(2, to - from + 1);
    const part = { width: (slots - 1) * step, height: frame.height, slots };
    const move = width - part.width;
    return drawSeries([{ values: shown.slice(from, to + 1), color: PRESSURE[kind] }], 1, part).map(
      (one) => ({ ...one, d: movePath(one.d, move) }),
    );
  });
}

const movePath = (d: string, by: number): string =>
  d.replace(/([ML])(-?[\d.]+)/g, (_all, letter: string, x: string) => {
    return `${letter}${Math.round((Number(x) + by) * 100) / 100}`;
  });

const GRID = [0.25, 0.5, 0.75];

/** A graph that goes from right to left. It draws again only when there is a new moment. */
export const Graph = React.memo(function Graph({
  width,
  height,
  label,
  draw,
  slots = MOMENTS,
}: {
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly draw: (frame: Frame) => readonly Drawn[];
  readonly slots?: number;
}) {
  const { theme } = useKgxUi();
  const drawn = React.useMemo(() => draw({ width, height, slots }), [draw, width, height, slots]);
  const css = (token: ColorToken, alpha?: number): string =>
    resolveColorToCss(colorToken(token, alpha), theme, false);
  const grid = GRID.map((part) => `M0 ${height * part}L${width} ${height * part}`).join('');
  return (
    <Box
      role="img"
      ariaLabel={label}
      dataKind="monitor-graph"
      style={{
        layout: { width: px(width), height: px(height), flexShrink: 0, overflow: 'hidden' },
        corners: corners(6),
        material: new SolidMaterial(colorToken('textPrimary', 0.05)),
      }}
    >
      <VectorGraphic
        ariaHidden
        preserveColors
        viewWidth={width}
        viewHeight={height}
        width={width}
        height={height}
        paths={[
          { d: grid, fill: 'none', stroke: css('separator'), strokeWidth: 0.5 },
          ...drawn
            .filter(({ d }) => d !== '')
            .map(({ d, color, kind }) =>
              kind === 'area'
                ? { d, fill: css(color, 0.32) }
                : {
                    d,
                    fill: 'none',
                    stroke: css(color),
                    strokeWidth: 1.4,
                    strokeLinejoin: 'round' as const,
                  },
            ),
        ]}
      />
    </Box>
  );
});

/** The system below and what the person runs above it. */
export const loadSeries = (
  moments: readonly { readonly user: number; readonly system: number }[],
): readonly Series[] => {
  const system = moments.map((one) => one.system);
  return [
    { values: system, color: SYSTEM_COLOR },
    { values: moments.map((one) => one.system + one.user), color: USER_COLOR, under: system },
  ];
};

export const useMoments = (session: {
  readonly moments: {
    readonly subscribe: (listener: () => void) => () => void;
    readonly state: () => readonly Moment[];
  };
}): readonly Moment[] =>
  React.useSyncExternalStore(
    session.moments.subscribe,
    session.moments.state,
    session.moments.state,
  );
