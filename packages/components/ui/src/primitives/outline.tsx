/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  px,
  type BorderSpec,
  type ColorValue,
  type EdgeInsets,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';
import { DecorationLayer } from '../design/layer.js';
import { SkinRim } from '../design/skin.js';
import type { KgxUiContextValue } from './context.js';
import { GlassRim, type GlassRimProps } from './glass-rim.js';

/** Outlines that say something: a field that is wrong, a control that has the focus. */
const MEANINGFUL: ReadonlySet<SemanticColorToken> = new Set([
  'focusRing',
  'accent',
  'critical',
  'warning',
  'success',
  'info',
]);

/** What a coloured rim says as well as a border does. Focus and selection stay with the border. */
const TONES: ReadonlySet<SemanticColorToken> = new Set(['critical', 'warning', 'success', 'info']);

/** Wider than this a border is a frame somebody asked for, not the edge of a piece of glass. */
const HAIRLINE_PX = 1.5;

const isHairline = (border: BorderSpec | undefined): border is BorderSpec =>
  border !== undefined &&
  border.width > 0 &&
  border.width <= HAIRLINE_PX &&
  border.style !== 'none' &&
  !border.sides &&
  border.color.kind !== 'transparent';

/** The colour of an outline that has one, for a rim that takes its place. Greys have none. */
function hueOf(color: ColorValue, { theme }: KgxUiContextValue): ColorValue | undefined {
  const [r, g, b] = resolveColorToSrgb(color, theme);
  return Math.max(r, g, b) - Math.min(r, g, b) > 24 ? { kind: 'rgba', r, g, b, a: 1 } : undefined;
}

type RimElement = React.ReactElement<Partial<GlassRimProps>>;
type LayerElement = React.ReactElement<React.ComponentProps<typeof DecorationLayer>>;

function isRim(node: React.ReactNode): node is RimElement {
  if (!React.isValidElement(node)) return false;
  if (node.type === GlassRim) return true;
  if (node.type !== SkinRim) return false;
  // Under a design the theme decides whether this decoration is a rim at all.
  const { skin, slot = 'decoration', ...kit } = node.props as React.ComponentProps<typeof SkinRim>;
  return !skin.design || Boolean(skin.decoration(slot, kit).rim);
}

const isRimLayer = (node: React.ReactNode): node is LayerElement =>
  React.isValidElement<LayerElement['props']>(node) &&
  node.type === DecorationLayer &&
  Boolean(node.props.decoration.rim);

/** New properties for a rim, or nothing to take it away. */
type RimChange = (rim: Partial<GlassRimProps>) => Partial<GlassRimProps> | null;

/** Changes the rims among the children. Every other child keeps its place, and so its state. */
function mapRims(node: React.ReactNode, change: RimChange, depth = 0): React.ReactNode {
  if (isRim(node)) {
    const next = change(node.props);
    return next && React.cloneElement(node, { key: node.key ?? 'rim', ...next });
  }
  if (isRimLayer(node)) {
    const { decoration } = node.props;
    const next = change(decoration.rim ?? {});
    const rim = next && decoration.rim && { ...decoration.rim, ...next };
    return React.cloneElement(node, {
      key: node.key ?? 'rim',
      decoration: { ...decoration, rim },
    });
  }
  if (depth > 2) return node;
  if (Array.isArray(node)) {
    let changed = false;
    const next = node.map((child: React.ReactNode) => {
      const mapped = mapRims(child, change, depth + 1);
      changed ||= mapped !== child;
      return mapped;
    });
    return changed ? next : node;
  }
  if (
    React.isValidElement<{ readonly children?: React.ReactNode }>(node) &&
    node.type === React.Fragment
  ) {
    const children = mapRims(node.props.children, change, depth + 1);
    return children === node.props.children ? node : React.cloneElement(node, undefined, children);
  }
  return node;
}

function hasOwnColour(children: React.ReactNode): boolean {
  let found = false;
  mapRims(children, (rim) => {
    found ||= Boolean(rim.tintColor ?? rim.effectColors);
    return rim;
  });
  return found;
}

/**
 * Gives the room of the border to the padding, so text stays where it was. A side without padding
 * holds something that reaches the edge, such as a picture, and it goes on reaching it.
 */
function widen(padding: EdgeInsets, by: number): EdgeInsets {
  const side = (value: EdgeInsets['top']) =>
    value?.unit === 'px' && value.value > 0 ? px(value.value + by) : value;
  return {
    top: side(padding.top),
    right: side(padding.right),
    bottom: side(padding.bottom),
    left: side(padding.left),
  };
}

/** The radius of the surface's own edge, where the rim moves to. A capsule has half its height. */
function outerRadius({ corners, layout }: UiStyleSpec): number | undefined {
  const radius = corners?.topLeft;
  if (radius === undefined || radius < 999) return radius;
  const { height } = layout ?? {};
  return height?.unit === 'px' ? height.value / 2 : undefined;
}

/**
 * Leaves a glass surface with one outline. A rim is drawn inside the border of its surface, and
 * the two together look like a mistake: two lines a pixel apart. So the rim takes the place of a
 * plain border, with its colour if it had one, and gives way to a border that means something.
 */
export function singleOutline<
  T extends { readonly style?: UiStyleSpec; readonly children?: React.ReactNode },
>(props: T, ctx: KgxUiContextValue): T {
  const { style, children } = props;
  const border = style?.border;
  // Without its glass a surface shows no rim, so the border is all it has.
  if (
    !style ||
    !isHairline(border) ||
    ctx.viewport.reducedTransparency ||
    ctx.viewport.highContrast
  )
    return props;
  const token = border.color.kind === 'token' ? border.color.name : undefined;
  const meaningful =
    token !== undefined && MEANINGFUL.has(token) && !(TONES.has(token) && hasOwnColour(children));
  const { width } = border;
  const hue = meaningful ? undefined : hueOf(border.color, ctx);
  const radiusPx = outerRadius(style);
  const outwards = (rim: Partial<GlassRimProps>): Partial<GlassRimProps> => ({
    ...(rim.radiusPx === undefined || radiusPx === undefined ? {} : { radiusPx }),
    ...(hue && !rim.tintColor && !rim.effectColors ? { tintColor: hue } : {}),
  });
  const next = mapRims(children, (rim) => (meaningful ? null : outwards(rim)));
  const { glassRim } = style;
  if (next === children && !glassRim) return props;
  if (meaningful)
    return {
      ...props,
      children: next,
      style: glassRim ? { ...style, glassRim: undefined } : style,
    };
  const options = typeof glassRim === 'object' ? glassRim : {};
  const padding = style.layout?.padding;
  return {
    ...props,
    children: next,
    style: {
      ...withoutBorder(style),
      ...(glassRim ? { glassRim: { ...options, ...outwards(options) } } : {}),
      ...(padding ? { layout: { ...style.layout, padding: widen(padding, width) } } : {}),
    },
  };
}

function withoutBorder(style: UiStyleSpec | undefined): UiStyleSpec {
  const { border: _border, states, ...rest } = style ?? {};
  if (!states) return rest;
  const quiet = Object.fromEntries(
    Object.entries(states).map(([name, state]) => {
      const { border, ...others } = state ?? {};
      const meaningful =
        border !== undefined &&
        (!isHairline(border) ||
          (border.color.kind === 'token' && MEANINGFUL.has(border.color.name)));
      return [name, meaningful ? state : others];
    }),
  );
  return { ...rest, states: quiet };
}
