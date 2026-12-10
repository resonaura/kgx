/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { cardContract } from '@kazumigx/contracts';
import { corners, insets, mergeStyleSpecs, type UiStyleSpec } from '@kazumigx/ir';
import { decoration, surface, themed, withPolicyMaterial, type Decoration } from './apply.js';
import type { DesignState } from './resolve.js';
import { intentSelection, slotSkin } from './slots.js';

export interface CardDesignInput {
  readonly design: DesignState;
  readonly variant: 'plain' | 'glass';
  /** Only explicit props; theme geometry wins otherwise. */
  readonly radiusPx: number | undefined;
  readonly paddingPx: number | undefined;
  readonly hovered: boolean;
  /** The Haus look (material, border, corners, shadows) without its rim. */
  readonly kitLook: UiStyleSpec;
}

export interface CardDesign {
  readonly style: UiStyleSpec;
  readonly decoration: Decoration;
}

/** Card skin from the active theme's `card` contract. */
export function designCard(input: CardDesignInput): CardDesign {
  const component = input.design.resolved.component(cardContract.name);
  const selection = intentSelection(component, { variant: input.variant });
  const structure: UiStyleSpec = {
    layout: {
      display: 'flex',
      direction: 'column',
      flexShrink: 0,
      position: 'relative',
      overflow: 'hidden',
      padding: insets(input.paddingPx ?? 22),
    },
  };
  const skin = slotSkin(component, 'surface', selection);
  let style = surface(structure, input.kitLook, skin);
  if (themed(skin)) {
    const roles = input.variant === 'glass' ? ['card'] : ['cardPlain', 'card'];
    style = withPolicyMaterial(style, input.design.resolved, roles);
  }
  style = mergeStyleSpecs(
    style,
    input.radiusPx !== undefined ? { corners: corners(input.radiusPx) } : undefined,
    input.paddingPx !== undefined ? { layout: { padding: insets(input.paddingPx) } } : undefined,
  );
  const radius = Math.max(0, (style.corners?.topLeft ?? 0) - 1);
  const kitRim = { preset: 'card' as const, opacity: input.hovered ? 0.68 : 0.46 };
  const deco = decoration(slotSkin(component, 'decoration', selection), kitRim);
  return {
    style,
    decoration: deco.rim ? { ...deco, rim: { radiusPx: radius, ...deco.rim } } : deco,
  };
}
