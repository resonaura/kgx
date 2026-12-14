/* SPDX-License-Identifier: Apache-2.0. */
import type { UiTheme } from '@kgx/ir';
import type { ResolvedChartTheme } from '../core/palette.js';
import { createEmptyScene, type ChartScene } from '../core/scene.js';
import type { ChartBaseOptions, ChartCircularInput } from '../core/types.js';
import { buildCircularScene } from './circular.js';

function arrayValue(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/** Compose the existing proportional-series compiler; all renderers consume the same scene. */
export function buildProportionalScene(
  kind: 'pie' | 'donut',
  data: ChartCircularInput,
  options: ChartBaseOptions,
  chartTheme: ResolvedChartTheme,
  uiTheme: UiTheme,
  width: number,
  height: number,
  hiddenIds: ReadonlySet<string>,
  activeIndex: number | null,
): ChartScene {
  if ('items' in data && 'rings' in data)
    throw new Error('Circular data must provide either items or rings, not both');
  if ('items' in data)
    return buildCircularScene(
      kind,
      data,
      options,
      chartTheme,
      uiTheme,
      width,
      height,
      hiddenIds,
      activeIndex,
    );
  if (!arrayValue(data.rings)) throw new Error('Circular rings must be an array');
  const ids = new Set<string>();
  const scenes: ChartScene[] = [];
  const gap = Math.min(0.035, 0.2 / Math.max(1, data.rings.length));
  const band = (0.66 - gap * (data.rings.length - 1)) / Math.max(1, data.rings.length);
  let hitOffset = 0;
  for (const [index, ring] of data.rings.entries()) {
    if (typeof ring.id !== 'string' || !ring.id || ids.has(ring.id))
      throw new Error('Circular ring ids must be nonempty and unique');
    ids.add(ring.id);
    const innerRatio = ring.innerRadiusRatio ?? 0.34 + index * (band + gap);
    const outerRatio =
      ring.outerRadiusRatio ?? (index === data.rings.length - 1 ? 1 : innerRatio + band);
    if (
      !Number.isFinite(innerRatio) ||
      !Number.isFinite(outerRatio) ||
      innerRatio < 0 ||
      innerRatio >= outerRatio ||
      outerRatio > 1
    )
      throw new Error(
        `Circular ring ${ring.id} requires 0 <= innerRadiusRatio < outerRadiusRatio <= 1`,
      );
    const sliceIds = new Set<string>();
    const items = ring.items.map((item) => {
      if (typeof item.id !== 'string' || !item.id || sliceIds.has(item.id))
        throw new Error(`Circular ring ${ring.id} slice ids must be nonempty and unique`);
      sliceIds.add(item.id);
      return { ...item, id: JSON.stringify([ring.id, item.id]), detail: item.detail ?? ring.label };
    });
    const scene = buildCircularScene(
      kind,
      { ...ring, items, unit: ring.unit ?? data.unit },
      options,
      chartTheme,
      uiTheme,
      width,
      height,
      hiddenIds,
      activeIndex,
      { innerRatio, outerRatio, hitOffset },
    );
    hitOffset += scene.hitTargets.length;
    scenes.push({
      ...scene,
      legend: scene.legend.map((entry) => ({
        ...entry,
        label: `${ring.label ?? ring.id}: ${entry.label}`,
      })),
    });
  }
  const painted = scenes.filter((scene) => scene.hitTargets.length > 0);
  const legend = scenes.flatMap((scene) => scene.legend);
  if (!painted.length)
    return {
      ...createEmptyScene(width, height, options.emptyMessage ?? 'No proportional data available'),
      legend,
    };
  const left = Math.min(...painted.map((scene) => scene.plot.left));
  const top = Math.min(...painted.map((scene) => scene.plot.top));
  const right = Math.max(...painted.map((scene) => scene.plot.right));
  const bottom = Math.max(...painted.map((scene) => scene.plot.bottom));
  return {
    width,
    height,
    plot: { left, top, right, bottom, width: right - left, height: bottom - top },
    gradients: [],
    commands: painted.flatMap((scene) => scene.commands),
    hitTargets: painted.flatMap((scene) => scene.hitTargets),
    legend,
    ariaSummary: `Nested ${kind} chart. ${scenes.map((scene, index) => `${data.rings[index]?.label ?? data.rings[index]?.id}: ${scene.ariaSummary}`).join('. ')}`,
  };
}
