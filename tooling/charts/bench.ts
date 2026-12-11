/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Compares `@kgx/charts` (TS) against `kgx_charts` (Rust, release) on identical
 * 100k-point decimation and 3x100k multi-series chart scene workloads (ADR 0005).
 */

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  buildChartScene,
  decimateSeriesPoints,
  type ChartCartesianSeries,
  type ChartSeriesPoint,
} from '../../packages/components/charts/dist/index.js';
import { resolveTheme } from '../../packages/core/theme/dist/index.js';
import { mizu } from '../../packages/themes/mizu/dist/index.js';

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

function bench(warmup: number, iters: number, fn: () => void): number {
  for (let i = 0; i < warmup; i++) fn();
  const times: number[] = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  return median(times);
}

function makePoints(n: number, scale = 1, offset = 0): ChartSeriesPoint[] {
  const out: ChartSeriesPoint[] = [];
  for (let i = 0; i < n; i++) {
    const x = i;
    const y =
      (Math.sin(x * 0.003) * 40 + Math.cos(x * 0.041) * 7.5 + (i % 97) * 0.05) * scale + offset;
    out.push({ x, y });
  }
  return out;
}

const N = 100_000;
const BUDGET = 500;

// Create fresh arrays per iteration so @kgx/charts's WeakMap cache measures cold compute fairly.
const tsLttbMs = bench(3, 15, () => {
  const pts = makePoints(N);
  const out = decimateSeriesPoints(pts, 800, { mode: 'lttb', maxPoints: BUDGET });
  if (out.length === 0) throw new Error('empty');
});

const tsSmartMs = bench(3, 15, () => {
  const pts = makePoints(N);
  const out = decimateSeriesPoints(pts, 800, { mode: 'smart', maxPoints: BUDGET });
  if (out.length === 0) throw new Error('empty');
});

// Pure decimation without allocation time (measure allocation baseline separately).
const allocMs = bench(3, 15, () => {
  const pts = makePoints(N);
  if (pts.length === 0) throw new Error('empty');
});

const uiTheme = resolveTheme(mizu, { palette: 'kazumi', appearance: 'dark' }).ui;

const tsSceneColdMs = bench(2, 10, () => {
  const series: ChartCartesianSeries[] = [
    { id: 's1', name: 's1', data: makePoints(N, 1, 0) },
    { id: 's2', name: 's2', data: makePoints(N, 0.8, 5) },
    { id: 's3', name: 's3', data: makePoints(N, -0.6, 12) },
  ];
  const scene = buildChartScene(
    {
      kind: 'line',
      series,
      decimation: { mode: 'smart', maxPoints: BUDGET },
    },
    { width: 800, height: 420, theme: uiTheme },
  );
  if (scene.commands.length === 0) throw new Error('empty');
});

const root = resolve(import.meta.dirname, '../..');
const rawRust = execFileSync(
  process.execPath,
  [
    resolve(root, 'scripts/cargo.ts'),
    'crates/engine/packages/charts',
    'run',
    '--release',
    '--example',
    'bench',
  ],
  { cwd: root, encoding: 'utf8' },
);
const jsonLine = rawRust
  .trim()
  .split('\n')
  .reverse()
  .find((line) => line.startsWith('{'));
if (!jsonLine) throw new Error(`unexpected rust bench output:\n${rawRust}`);
const rust = JSON.parse(jsonLine) as {
  lttb_100k_ms: number;
  smart_100k_ms: number;
  scene_svg_3x100k_ms: number;
};

const tsLttbNet = Math.max(0.01, tsLttbMs - allocMs);
const tsSmartNet = Math.max(0.01, tsSmartMs - allocMs);
const tsSceneNet = Math.max(0.01, tsSceneColdMs - allocMs * 3);

console.log('\nChart Core Benchmark (median ms, 100k points -> 500 pts):');
console.table([
  {
    workload: 'LTTB 100k -> 500',
    ts_ms: Number(tsLttbNet.toFixed(3)),
    rust_ms: Number(rust.lttb_100k_ms.toFixed(3)),
    speedup: `${(tsLttbNet / rust.lttb_100k_ms).toFixed(1)}x`,
  },
  {
    workload: 'SmartExtrema 100k -> 500',
    ts_ms: Number(tsSmartNet.toFixed(3)),
    rust_ms: Number(rust.smart_100k_ms.toFixed(3)),
    speedup: `${(tsSmartNet / rust.smart_100k_ms).toFixed(1)}x`,
  },
  {
    workload: '3x100k scene (+SVG in Rust)',
    ts_ms: Number(tsSceneNet.toFixed(3)),
    rust_ms: Number(rust.scene_svg_3x100k_ms.toFixed(3)),
    speedup: `${(tsSceneNet / rust.scene_svg_3x100k_ms).toFixed(1)}x`,
  },
]);
