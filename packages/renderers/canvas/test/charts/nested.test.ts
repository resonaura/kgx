/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { loadImage } from '@napi-rs/canvas';
import {
  Theme,
  buildChartScene,
  paintChartSceneToCanvas,
  serializeChartSceneToSvg,
  type KgxChartSpec,
} from './kit.js';
import { NODE_CANVAS_BACKEND } from '../../src/node.js';

const spec: KgxChartSpec = {
  kind: 'donut',
  circular: {
    rings: [
      {
        id: 'inner',
        innerRadiusRatio: 0.25,
        outerRadiusRatio: 0.5,
        padAngleDeg: 0,
        items: [{ id: 'value', label: 'Inner', value: 3200, color: '#df2438' }],
      },
      {
        id: 'outer',
        innerRadiusRatio: 0.65,
        outerRadiusRatio: 1,
        padAngleDeg: 0,
        items: [{ id: 'value', label: 'Outer', value: 4800, color: '#2458df' }],
      },
    ],
  },
};
const samples = [
  { x: 156, y: 120, rgba: [223, 36, 56, 255] },
  { x: 200, y: 120, rgba: [36, 88, 223, 255] },
  { x: 120, y: 120, rgba: [0, 0, 0, 0] },
  { x: 174, y: 120, rgba: [0, 0, 0, 0] },
];

describe('nested chart scenes on the existing painters', () => {
  it('paints exact ring colors, the shared hole and the gap through Skia Canvas and SVG at both densities', async () => {
    const scene = buildChartScene(spec, {
      width: 240,
      height: 240,
      theme: Theme.kazumi.forAppearance('dark'),
    });
    for (const dpr of [1, 2]) {
      const canvas = NODE_CANVAS_BACKEND.createCanvas(240, 240);
      expect(paintChartSceneToCanvas(canvas, scene, { dpr })).toBe(true);
      for (const sample of samples)
        expect([
          ...canvas.getContext('2d').getImageData(sample.x * dpr, sample.y * dpr, 1, 1).data,
        ]).toEqual(sample.rgba);
    }
    const image = await loadImage(Buffer.from(serializeChartSceneToSvg(scene)));
    const context = NODE_CANVAS_BACKEND.createCanvas(240, 240).getContext('2d');
    context.drawImage(image, 0, 0);
    for (const sample of samples)
      expect([...context.getImageData(sample.x, sample.y, 1, 1).data]).toEqual(sample.rgba);
  });

  it('keeps totals and hit geometry while adapting the existing palette to theme changes', () => {
    const themed: KgxChartSpec = {
      kind: 'donut',
      circular: {
        rings: [
          {
            id: 'inner',
            items: [
              { id: 'one', label: 'One', value: 3200 },
              { id: 'two', label: 'Two', value: 6800 },
            ],
          },
          {
            id: 'outer',
            items: [
              { id: 'one', label: 'One', value: 4800 },
              { id: 'two', label: 'Two', value: 5200 },
            ],
          },
        ],
      },
    };
    const scenes = [
      Theme.kazumi.forAppearance('dark'),
      Theme.kazumi.forAppearance('light'),
      Theme.preset('ocean').forAppearance('dark'),
    ].map((theme) => buildChartScene(themed, { width: 240, height: 240, theme }));
    const first = scenes[0];
    if (!first) throw new Error('Missing scene');
    for (const scene of scenes) {
      expect(scene.hitTargets.map((target) => target.tooltip.rows[0]?.value)).toEqual(
        first.hitTargets.map((target) => target.tooltip.rows[0]?.value),
      );
      expect(
        scene.hitTargets.map((target) =>
          target.kind === 'wedge'
            ? [target.innerRadius, target.outerRadius, target.startAngle, target.endAngle]
            : [],
        ),
      ).toEqual(
        first.hitTargets.map((target) =>
          target.kind === 'wedge'
            ? [target.innerRadius, target.outerRadius, target.startAngle, target.endAngle]
            : [],
        ),
      );
    }
    expect(new Set(scenes.map((scene) => scene.legend[0]?.color)).size).toBeGreaterThan(1);
  });
});
