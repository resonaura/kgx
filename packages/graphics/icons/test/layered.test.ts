/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  around,
  circlePath,
  linePath,
  polygonPath,
  rectPath,
  renderLayeredIcon,
  type LayeredIcon,
  type LayeredIconLook,
} from '../src/index.js';

const ICON: LayeredIcon = {
  ground: { light: '#ffffff' },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.5 },
      translucency: 0.25,
      layers: [
        { path: 'M0 0H10V10Z', light: ['#ff0000', '#800000'], dark: '#00ff00', tintable: [1, 0.5] },
      ],
    },
    { specular: false, layers: [{ path: 'M1 1H2V2Z', light: '#0000ff', tintable: 0 }] },
  ],
};
const draw = (look: Partial<LayeredIconLook> = {}, icon = ICON): string =>
  renderLayeredIcon(icon, { appearance: 'default', dark: false, ...look });
/** The colours and opacities of a gradient, from the top to the bottom. */
const stops = (svg: string, id: string): readonly string[] =>
  [
    ...(new RegExp(`id="${id}".*?</linearGradient>`).exec(svg)?.[0] ?? '').matchAll(
      /stop-color="(.*?)" stop-opacity="(.*?)"/g,
    ),
  ].map(([, color, opacity]) => `${color} ${opacity}`);

describe('an icon in layers', () => {
  it('takes the colours of each theme from the same shapes', () => {
    expect(stops(draw(), 'p0-0')).toEqual(['#ff0000 1', '#800000 0.75']);
    for (const look of [{ dark: true }, { appearance: 'dark' as const }]) {
      expect(stops(draw(look), 'p0-0')).toEqual(['#00ff00 1', '#00ff00 0.75']);
      // A layer or a ground that says nothing of the dark theme has something to stand on.
      expect(stops(draw(look), 'p1-0')).toEqual(['#0000ff 1', '#0000ff 1']);
      expect(stops(draw(look), 'ground')).toEqual(['#313133 1', '#141414 1']);
    }
  });

  it('leaves only brightness to clear and tinted icons', () => {
    expect(stops(draw({ appearance: 'clear' }), 'p0-0')).toEqual(['#ffffff 0.96', '#ffffff 0.398']);
    expect(draw({ appearance: 'clear' })).not.toContain('#ff0000');
    const tinted = draw({ appearance: 'tinted', tint: 'red', dark: true });
    expect(tinted).not.toContain('#0000ff');
    expect(tinted).not.toBe(draw({ appearance: 'tinted', tint: 'blue', dark: true }));
    expect(tinted).not.toBe(draw({ appearance: 'tinted', tint: 'red' }));
  });

  it('has an open ground where glass lies below it, and a full one when it is tinted', () => {
    expect(stops(draw({ appearance: 'clear', dark: true }), 'ground')[0]).toMatch(/^#000000/);
    expect(stops(draw({ appearance: 'clear' }), 'ground')[0]).toMatch(/^#ffffff/);
    for (const dark of [false, true]) {
      const ground = (appearance: 'clear' | 'tinted'): readonly number[] =>
        stops(draw({ appearance, dark, glass: true }), 'ground').map((stop) =>
          Number(stop.split(' ')[1]),
        );
      expect(Math.max(...ground('clear'))).toBeLessThan(0.25);
      expect(ground('tinted')).toEqual([1, 1]);
    }
    expect(draw({ appearance: 'clear', glass: true })).not.toContain('url(#rim)');
    expect(draw({ appearance: 'clear' })).toContain('url(#rim)');
    expect(draw({ appearance: 'default', rim: false })).not.toContain('url(#rim)');
  });

  it('gives light and shadow to the groups that ask for them', () => {
    const svg = draw();
    expect(svg.match(/mask="url\(#lp0-0[bt]\)"/g)).toHaveLength(2);
    expect(svg).not.toContain('lp1-0');
    expect(svg.match(/data-part="shadow"/g)).toHaveLength(1);
    expect(draw({}, { ...ICON, groups: ICON.groups.slice(1) })).not.toContain('data-part="shadow"');
  });

  it('has no filters, for which a renderer on the CPU needs a second each', () => {
    for (const appearance of ['default', 'dark', 'clear', 'tinted'] as const) {
      expect(draw({ appearance })).not.toContain('<filter');
    }
  });

  it('lets nothing but paths and colours of a foreign file through', () => {
    const layer = { path: 'M0 0H1V1Z', light: '#ffffff', tintable: 1 };
    const of = (change: object): LayeredIcon => ({
      ...ICON,
      groups: [{ layers: [{ ...layer, ...change }] }],
    });
    expect(() => draw({}, of({ path: 'M0 0"/><script>' }))).toThrow(TypeError);
    expect(() => draw({}, of({ light: 'url(#x)' }))).toThrow(TypeError);
    expect(() => draw({}, { ...ICON, ground: { light: 'red"' } })).toThrow(TypeError);
  });
});

describe('paths of icons', () => {
  it('runs all one way, so that shapes on each other do not cut holes', () => {
    /** Twice the signed area of the corners: above 0 is clockwise on a canvas. */
    const area = (points: readonly (readonly [number, number])[]): number =>
      points.reduce((sum, [x, y], at) => {
        const [nx, ny] = points[(at + 1) % points.length] ?? [x, y];
        return sum + x * ny - nx * y;
      }, 0);
    expect(area([0, 90, 180, 270].map((at) => around([0, 0], 10, at)))).toBeGreaterThan(0);
    for (const path of [
      circlePath(5, 5, 5),
      linePath([0, 0], [10, 0], 2),
      rectPath(0, 0, 9, 9, 2),
    ]) {
      expect(path.match(/[aA][\d.]+ [\d.]+ 0 \d (\d)/g)?.every((arc) => arc.endsWith('1'))).toBe(
        true,
      );
    }
  });

  it('never rounds a corner past the middle of its sides', () => {
    const square = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ] as const;
    expect(polygonPath(square, 99)).toBe(
      'M0 5Q0 0 5 0L5 0Q10 0 10 5L10 5Q10 10 5 10L5 10Q0 10 0 5Z',
    );
  });
});
