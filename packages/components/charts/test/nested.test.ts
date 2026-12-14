/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { Theme } from '@kgx/ir';
import { buildChartScene } from '../src/builders/index.js';
import { hitTestChartScene, type ChartScene } from '../src/core/scene.js';
import type {
  ChartCircularInput,
  ChartCircularRingsData,
  KgxChartSpec,
} from '../src/core/types.js';

const circular: ChartCircularRingsData = {
  unit: '$',
  rings: [
    {
      id: 'last',
      label: 'Last year',
      innerRadiusRatio: 0.3,
      outerRadiusRatio: 0.5,
      items: [
        { id: 'q1', label: 'Q1', value: 3200 },
        { id: 'q2', label: 'Q2', value: 6800 },
      ],
    },
    {
      id: 'this',
      label: 'This year',
      innerRadiusRatio: 0.65,
      outerRadiusRatio: 0.9,
      items: [
        { id: 'q1', label: 'Q1', value: 4800 },
        { id: 'q2', label: 'Q2', value: 5200 },
      ],
    },
  ],
};
function build(
  data: ChartCircularInput = circular,
  hiddenIds: ReadonlySet<string> = new Set(),
  activeIndex: number | null = null,
) {
  return buildChartScene(
    { kind: 'donut', circular: data },
    { width: 400, height: 400, theme: Theme.kazumi.forAppearance('dark'), hiddenIds, activeIndex },
  );
}
function wedge(scene: ChartScene, index: number) {
  const target = scene.hitTargets[index];
  if (target?.kind !== 'wedge') throw new Error(`No wedge ${index}`);
  return target;
}
function center(scene: ChartScene, index: number, radius?: number) {
  const target = wedge(scene, index);
  const angle = (target.startAngle + target.endAngle) / 2;
  const r = radius ?? (target.innerRadius + target.outerRadius) / 2;
  return { x: target.cx + Math.cos(angle) * r, y: target.cy + Math.sin(angle) * r };
}

describe('nested circular chart composition', () => {
  it('normalizes each series independently, preserving same-named values and tooltip ownership', () => {
    const scene = build();
    expect(scene.hitTargets).toHaveLength(4);
    expect(new Set(scene.legend.map((entry) => entry.id)).size).toBe(4);
    expect(wedge(scene, 0).tooltip.rows[0]?.value).toContain('3,200');
    expect(wedge(scene, 2).tooltip.rows[0]?.value).toContain('4,800');
    expect(wedge(scene, 0).tooltip.subtitle).toBe('Last year');
    expect(wedge(scene, 2).tooltip.subtitle).toBe('This year');
    expect(wedge(scene, 0).tooltip.rows[0]?.secondary).toBe('32.0%');
    expect(wedge(scene, 2).tooltip.rows[0]?.secondary).toBe('48.0%');
    for (let index = 0; index < 4; index++) {
      const point = center(scene, index);
      expect(hitTestChartScene(scene, point.x, point.y)).toBe(index);
    }
    // Empty center, gap and outside are not attributed to either ring by legacy hit padding.
    expect(hitTestChartScene(scene, 200, 200)).toBeNull();
    const gap = center(scene, 0, (wedge(scene, 0).outerRadius + wedge(scene, 2).innerRadius) / 2);
    expect(hitTestChartScene(scene, gap.x, gap.y)).toBeNull();
    expect(hitTestChartScene(scene, 399, 200)).toBeNull();
  });

  it('hides one ring slice without changing the other ring and keeps global hover indices', () => {
    const original = build();
    const id = original.legend[0]?.id;
    if (!id) throw new Error('Missing legend entry');
    const scene = build(circular, new Set([id]), 1);
    expect(scene.hitTargets).toHaveLength(3);
    expect(scene.legend[0]?.hidden).toBe(true);
    expect(wedge(scene, 0).tooltip.rows[0]?.secondary).toBe('100.0%');
    expect(wedge(scene, 1).tooltip.rows[0]?.secondary).toBe('48.0%');
    const commands = scene.commands.filter((command) => command.kind === 'wedge');
    expect(commands.map((command) => command.opacity)).toEqual([0.56, 1, 0.56]);
    expect(wedge(scene, 1).tooltip.key).toBe(wedge(original, 2).tooltip.key);
  });

  it('supports automatic ring geometry, empty series, colliding textual IDs and rejects invalid geometry/IDs', () => {
    const automatic = build({
      rings: circular.rings.map(
        ({ innerRadiusRatio: _inner, outerRadiusRatio: _outer, ...ring }) => ring,
      ),
    });
    expect(wedge(automatic, 0).outerRadius).toBeLessThan(wedge(automatic, 2).innerRadius);
    const empty = build({ rings: [{ id: 'empty', items: [] }, ...circular.rings] });
    expect(empty.hitTargets).toHaveLength(4);
    expect(build({ rings: [] }).hitTargets).toHaveLength(0);
    expect(() => build({ rings: circular.rings, items: [] })).toThrow(/either items or rings/);
    const first = circular.rings[0];
    if (!first) throw new Error('Missing fixture');
    for (const patch of [
      { innerRadiusRatio: -1 },
      { innerRadiusRatio: 0.9, outerRadiusRatio: 0.5 },
      { outerRadiusRatio: Infinity },
      { outerRadiusRatio: 1.1 },
    ])
      expect(() => build({ rings: [{ ...first, ...patch }] })).toThrow(/requires 0/);
    expect(() => build({ rings: [first, first] })).toThrow(/unique/);
    expect(() =>
      build({
        rings: [
          {
            ...first,
            items: [first.items[0], first.items[0]].filter((item) => item !== undefined),
          },
        ],
      }),
    ).toThrow(/unique/);
    const collision = build({
      rings: [
        { id: 'a:b', items: [{ id: 'c', label: 'A', value: 1 }] },
        { id: 'a', items: [{ id: 'b:c', label: 'B', value: 1 }] },
      ],
    });
    expect(new Set(collision.legend.map((entry) => entry.id)).size).toBe(2);
  });

  it('keeps legacy single-ring geometry, center values and legend identifiers', () => {
    const spec: KgxChartSpec = {
      kind: 'donut',
      circular: {
        items: [{ id: 'legacy', label: 'Legacy', value: 100 }],
        centerLabel: 'Existing',
        centerValue: '100',
      },
    };
    const scene = buildChartScene(spec, {
      width: 400,
      height: 400,
      theme: Theme.kazumi.forAppearance('dark'),
    });
    expect(scene.legend[0]?.id).toBe('legacy');
    expect(wedge(scene, 0).tooltip.key).toBe('slice-legacy');
    expect(
      scene.commands.filter((command) => command.kind === 'text').map((command) => command.text),
    ).toEqual(['100', 'Existing']);
  });
});
