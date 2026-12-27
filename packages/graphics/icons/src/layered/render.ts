/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolveIconTintColor, type IconAppearance, type IconTintColor } from '../appearance.js';
import { UNIFIED_ICON_SQUIRCLE_PATH } from '../squircle.js';
import type { IconColors, IconGroup, IconLayer, IconPaint, LayeredIcon } from './types.js';

export interface LayeredIconLook {
  readonly appearance: IconAppearance;
  readonly dark: boolean;
  readonly tint?: IconTintColor | string;
  /** Real glass lies below the picture, so that its own ground is only a breath of colour. */
  readonly glass?: boolean;
  /** The colour of the place around the icon, as a hex colour: dark icons take on some of it. */
  readonly wash?: string;
  /** `false` where whoever shows the picture lights its edge. */
  readonly rim?: boolean;
}

type Stop = readonly [color: string, opacity: number];
type Ramp = readonly [top: Stop, bottom: Stop];

/** What the ground of a dark icon is where the icon does not say. */
const DARK_GROUND: IconPaint = ['#313133', '#141414'];
const HEX = /^#[0-9a-f]{6}$/i;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz\d\s.,+-]+$/;
const SHADE = { light: '#ffffff', dark: '#000000' } as const;

const round = (value: number): number => Math.round(value * 1000) / 1000;
const pair = <Value>(value: Value | readonly [Value, Value]): readonly [Value, Value] =>
  Array.isArray(value) ? [value[0], value[1]] : [value as Value, value as Value];

/** Icons may come from a program's own file, so nothing but a colour or a path gets through. */
function colorOf(color: string): string {
  if (!HEX.test(color)) throw new TypeError(`Not a colour of an icon: ${color}`);
  return color;
}
function pathOf(path: string): string {
  if (!PATH.test(path)) throw new TypeError('An icon has a layer that is no path.');
  return path;
}

export function mixHex(from: string, to: string, part: number): string {
  const channels = [1, 3, 5].map((at) => {
    const [a, b] = [from, to].map((color) => Number.parseInt(colorOf(color).slice(at, at + 2), 16));
    return Math.round((a ?? 0) + ((b ?? 0) - (a ?? 0)) * part)
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

const solid = (paint: IconPaint): Ramp => {
  const [top, bottom] = pair<string>(paint);
  return [
    [colorOf(top), 1],
    [colorOf(bottom), 1],
  ];
};

/** How much of the colour of the place a gray plate and gray parts on it take on. */
const WASH = { ground: 0.1, part: 0.05 } as const;

interface Style {
  readonly ground: Ramp;
  readonly paint: (colors: IconColors) => Ramp;
  /** How strong the light on the edges and the shadows are. */
  readonly light: number;
  readonly shadow: number;
}

/** Gray takes on the colour of the place, and a plate with a colour of its own keeps it. */
function washed([top, bottom]: Ramp, wash: string, part: number): Ramp {
  const paint = ([color, opacity]: Stop): Stop => {
    const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
      Number.parseInt(color.slice(at, at + 2), 16),
    );
    const most = Math.max(red, green, blue, 1);
    const gray = 1 - (most - Math.min(red, green, blue)) / most;
    return [mixHex(color, wash, part * gray ** 2), opacity];
  };
  return [paint(top), paint(bottom)];
}

function styleOf(
  icon: LayeredIcon,
  { appearance, dark, tint = 'automatic', glass = false, wash }: LayeredIconLook,
): Style {
  const bright =
    (paint: (level: number) => Stop) =>
    (colors: IconColors): Ramp => {
      const [top, bottom] = pair<number>(colors.tintable);
      return [paint(top), paint(bottom)];
    };
  const withMonochrome =
    (fallback: (colors: IconColors) => Ramp) =>
    (colors: IconColors): Ramp => {
      const custom = colors.monochrome;
      if (!custom) return fallback(colors);
      const [top, bottom] = pair<string>(dark ? custom.dark : custom.light);
      const opacity = dark ? custom.darkOpacity : custom.lightOpacity;
      return [
        [colorOf(top), opacity],
        [colorOf(bottom), opacity],
      ];
    };

  if (appearance === 'clear') {
    return {
      // The dark one is smoked glass and the light one is frosted.
      ground: dark
        ? [
            ['#000000', glass ? 0.14 : 0.34],
            ['#000000', glass ? 0.24 : 0.46],
          ]
        : [
            ['#ffffff', glass ? 0.22 : 0.34],
            ['#ffffff', glass ? 0.1 : 0.2],
          ],
      // Dim parts are clear glass, bright ones are frosted.
      paint: withMonochrome(bright((level) => ['#ffffff', 0.1 + 0.86 * level])),
      light: dark ? 0.55 : 0.9,
      shadow: glass ? 0.35 : 0.45,
    };
  }
  if (appearance === 'tinted') {
    const color = resolveIconTintColor(tint);
    return {
      ground: dark
        ? solid([mixHex('#2c2c2e', color, 0.08), mixHex('#121213', color, 0.05)])
        : solid([mixHex(color, SHADE.light, 0.24), mixHex(color, SHADE.dark, 0.1)]),
      paint: withMonochrome(
        bright((level) =>
          dark
            ? [mixHex(mixHex('#1d1d1f', color, 0.24), mixHex(color, SHADE.light, 0.22), level), 1]
            : [SHADE.light, 0.12 + 0.86 * level],
        ),
      ),
      light: dark ? 0.4 : 0.7,
      shadow: 0.6,
    };
  }
  const night = appearance === 'dark' || (icon.unframed && dark);
  const ground = solid(night ? (icon.ground.dark ?? DARK_GROUND) : icon.ground.light);
  return {
    ground: night && wash ? washed(ground, wash, WASH.ground) : ground,
    paint: (colors) => {
      const own = solid(night ? (colors.dark ?? colors.light) : colors.light);
      return night && wash ? washed(own, wash, WASH.part) : own;
    },
    light: night ? 0.5 : 0.8,
    shadow: 1,
  };
}

/** The colour that a part has at its top in a look, for what is drawn above the picture. */
export function iconColor(
  colors: IconColors,
  look: LayeredIconLook,
): { readonly color: string; readonly opacity: number } {
  const [[color, opacity]] = styleOf({ ground: { light: '#ffffff' }, groups: [] }, look).paint(
    colors,
  );
  return { color, opacity };
}

const gradient = (id: string, [top, bottom]: Ramp, more: string): string => {
  const stop = ([color, opacity]: Stop, offset: number): string =>
    `<stop offset="${offset}" stop-color="${color}" stop-opacity="${round(opacity)}"/>`;
  return `<linearGradient id="${id}" ${more}>${stop(top, 0)}${stop(bottom, 1)}</linearGradient>`;
};

/**
 * Light from above along the edges of each shape: what a copy that moved down leaves free at the
 * top is lit, and fainter what one that moved up leaves at the bottom. Masks rather than filters:
 * a renderer without a GPU for SVG takes a second for the filters of one icon.
 */
function edgeLight(id: string, shape: string, strength: number): readonly [string, string] {
  const part = (name: string, dy: number, opacity: number): readonly [string, string] => [
    `<mask id="${id}${name}" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">` +
      `<path ${shape} fill="#ffffff"/><path ${shape} fill="#000000" transform="translate(0 ${dy})"/></mask>`,
    `<path ${shape} fill="#ffffff" fill-opacity="${round(strength * opacity)}" mask="url(#${id}${name})"/>`,
  ];
  const [bottomMask, bottom] = part('b', -6, 0.26);
  const [topMask, top] = part('t', 9, 0.72);
  return [bottomMask + topMask, bottom + top];
}

/** How much of a soft shadow there is this far outside of the edge of its shape. */
const FALL = [
  [36, 0.036],
  [28, 0.081],
  [21, 0.147],
  [14, 0.242],
  [7, 0.363],
  [0, 0.62],
] as const;

/** A soft shadow as a pile of outlines, the widest first. */
function shadowOf(shape: string, paint: string, opacity: number): string {
  let under = 0;
  return FALL.map(([reach, part]) => {
    const wanted = part * opacity;
    const alpha = round((wanted - under) / (1 - under));
    under = wanted;
    const outline =
      reach === 0
        ? ''
        : ` stroke="${paint}" stroke-width="${reach * 2}" stroke-linejoin="round" stroke-opacity="${alpha}"`;
    // Fill and outline lie on each other, so only the outline of a wide one is drawn.
    return `<path ${shape} fill="${reach === 0 ? paint : 'none'}" fill-opacity="${alpha}"${outline}/>`;
  }).join('');
}

/** The whole icon in one look, as an SVG of its own. */
export function renderLayeredIcon(icon: LayeredIcon, look: LayeredIconLook): string {
  const style = styleOf(icon, look);
  const defs: string[] = [
    gradient('ground', style.ground, 'x1="0" y1="0" x2="0" y2="1"'),
    `<clipPath id="tile"><path d="${UNIFIED_ICON_SQUIRCLE_PATH}"/></clipPath>`,
    gradient(
      'rim',
      [
        ['#ffffff', 0.5 * style.light],
        ['#ffffff', 0.12 * style.light],
      ],
      'x1="0" y1="0" x2="0" y2="1"',
    ),
  ];
  const drawLayer = (layer: IconLayer, id: string, group: IconGroup): string => {
    const [top, bottom] = style.paint(layer);
    const through = 1 - (group.translucency ?? 0);
    // Along the canvas, so that shapes side by side are of one light.
    defs.push(
      gradient(
        id,
        [top, [bottom[0], bottom[1] * through]],
        'x1="0" y1="160" x2="0" y2="864" gradientUnits="userSpaceOnUse"',
      ),
    );
    const rule = layer.evenOdd ? ' fill-rule="evenodd"' : '';
    const opacity = layer.opacity === undefined ? '' : ` opacity="${round(layer.opacity)}"`;
    const shape = `d="${pathOf(layer.path)}"${rule}`;
    const plain = `<path ${shape} fill="url(#${id})"/>`;
    if (group.specular === false) return `<g${opacity}>${plain}</g>`;
    const [masks, light] = edgeLight(`l${id}`, shape, style.light);
    defs.push(masks);
    return `<g${opacity}>${plain}${light}</g>`;
  };
  const groups = icon.groups.map((group, index) => {
    const layers = group.layers.map((layer, at) => drawLayer(layer, `p${index}-${at}`, group));
    const opacity = (group.shadow?.opacity ?? 0) * style.shadow;
    if (!group.shadow || opacity <= 0) return `<g>${layers.join('')}</g>`;
    const chromatic = group.shadow.kind === 'chromatic';
    const shadows = group.layers.map(({ path, evenOdd, opacity: own = 1 }, at) =>
      shadowOf(
        `d="${pathOf(path)}"${evenOdd ? ' fill-rule="evenodd"' : ''}`,
        chromatic ? `url(#p${index}-${at})` : '#000000',
        opacity * own * (chromatic ? 1 : 0.55),
      ),
    );
    return `<g><g data-part="shadow" transform="translate(0 18)">${shadows.join('')}</g>${layers.join('')}</g>`;
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="${icon.viewBox?.join(' ') ?? '0 0 1024 1024'}">` +
    `<defs>${defs.join('')}</defs>` +
    (icon.unframed ? '' : `<path d="${UNIFIED_ICON_SQUIRCLE_PATH}" fill="url(#ground)"/>`) +
    `<g${icon.unframed ? '' : ' clip-path="url(#tile)\"'}>${groups.join('')}` +
    (icon.unframed || look.glass || look.rim === false
      ? ''
      : `<path d="${UNIFIED_ICON_SQUIRCLE_PATH}" fill="none" stroke="url(#rim)" stroke-width="10"/>`) +
    '</g></svg>'
  );
}
