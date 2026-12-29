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
import { appIconContourRadius, APP_ICON_METRICS, ICON_RENDERING_PARAMETERS } from '../src/index.js';
import { evaluateEnclosureSdf } from '../src/engine/enclosure.js';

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
    expect(stops(draw({ dark: true }), 'p0-0')).toEqual(stops(draw(), 'p0-0'));
    expect(stops(draw({ dark: true }, { ...ICON, unframed: true }), 'p0-0')).toEqual([
      '#00ff00 1',
      '#00ff00 0.75',
    ]);
    for (const look of [
      { appearance: 'dark' as const },
      { appearance: 'dark' as const, dark: true },
    ]) {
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

  it('bends what lies behind glass, and lets nothing straight through where it is open', () => {
    const LENS: LayeredIcon = {
      ...ICON,
      groups: [
        ...ICON.groups,
        {
          glass: { zoom: 1.5, rimZoom: 1, bevel: 40 },
          layers: [
            { path: 'M2 2H8V8Z', middle: [100, 200], light: '#ffffff', opacity: 0.1, tintable: 1 },
          ],
        },
      ],
    };
    const solid = draw({}, LENS);
    // The picture behind is drawn once and used by each step of the bend.
    expect(solid.match(/<g id="b2">/g)).toHaveLength(1);
    expect(solid.match(/<use href="#b2"/g)?.length).toBeGreaterThan(6);
    // The middle of the lens stays where it is: 100 - 100 * 1.5.
    expect(solid).toContain('translate(-50 -100) scale(1.5 1.5)');
    expect(solid).not.toContain('id="o2"');
    expect(draw({ appearance: 'clear' }, LENS)).toContain('mask="url(#o2)"');
    expect(() =>
      draw({}, { ...ICON, groups: [{ layers: [{ ...LENS.groups[2]!.layers[0]!, within: '"' }] }] }),
    ).toThrow(TypeError);
  });

  it('cuts holes instead of dark parts where colours are gone, and drops the fine ones', () => {
    const marks: LayeredIcon = {
      ...ICON,
      groups: [
        ICON.groups[0]!,
        {
          layers: [
            { path: 'M3 3H4V4Z', light: '#123456', tintable: 0, cut: true },
            { path: 'M5 5H6V6Z', light: '#654321', tintable: 1, fine: true },
          ],
        },
      ],
    };
    expect(draw({}, marks)).toContain('#123456');
    for (const appearance of ['clear', 'tinted'] as const) {
      const svg = draw({ appearance }, marks);
      expect(svg).toContain('mask="url(#c1)"');
      expect(svg).toContain('<path d="M3 3H4V4Z" fill="#000000"/>');
    }
    expect(draw({}, marks)).toContain('#654321');
    expect(draw({ small: true }, marks)).not.toContain('#654321');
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
it('renders unframed icons in their own viewBox without a tile or rim', () => {
  expect(draw()).toContain('viewBox="0 0 1024 1024"');
  for (const appearance of ['default', 'dark', 'clear', 'tinted'] as const) {
    const svg = draw({ appearance }, { ...ICON, unframed: true, viewBox: [80, 80, 864, 864] });
    expect(svg).toContain('viewBox="80 80 864 864"');
    expect(svg).toContain('fill="url(#p0-0)"');
    expect(svg).not.toContain('fill="url(#ground)"');
    expect(svg).not.toContain('clip-path="url(#tile)"');
    expect(svg).not.toContain('url(#rim)');
  }
});
it('follows the unified tile contour at a consistent inset', () => {
  const tileSize = 1024 * APP_ICON_METRICS.tileFraction;
  const half = tileSize / 2;
  const corner = (ICON_RENDERING_PARAMETERS.defaultEnclosureCornerRadius / 1024) * tileSize;
  for (let deg = 0; deg < 360; deg += 6) {
    const angle = (deg * Math.PI) / 180;
    for (const inset of [0, 48]) {
      const r = appIconContourRadius(angle, inset);
      const sdf = evaluateEnclosureSdf(
        Math.cos(angle) * r,
        Math.sin(angle) * r,
        half,
        half,
        corner,
      );
      expect(sdf.distance).toBeCloseTo(-inset, 2);
    }
  }
  expect(appIconContourRadius(Math.PI / 4, 48)).toBeGreaterThan(appIconContourRadius(0, 48));
});
