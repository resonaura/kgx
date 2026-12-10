/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { dialogContract } from '@kazumigx/contracts';
import {
  SolidMaterial,
  mergeStyleSpecs,
  rgba,
  transparentColor,
  type GlassRimStyle,
  type UiStyleSpec,
} from '@kazumigx/ir';
import { BARE_SKIN, decoration, surface, themed, type Decoration } from './apply.js';
import type { DesignState } from './resolve.js';
import { slotSkin } from './slots.js';

export interface DialogDesignInput {
  readonly design: DesignState;
  /** Presence progress 0..1 (fades the scrim and the panel). */
  readonly progress: number;
  readonly backdropStructure: UiStyleSpec;
  readonly kitBackdrop: UiStyleSpec;
  /** Panel layout plus its presence opacity/transform. */
  readonly structure: UiStyleSpec;
  /** The Haus panel look: corners, hairline border, drop shadow. */
  readonly kitLook: UiStyleSpec;
  /** The Haus glass fill for the panel's material layer. */
  readonly kitMaterial: UiStyleSpec['material'];
  readonly kitRim: GlassRimStyle | null;
}

export interface DialogDesign {
  readonly backdrop: UiStyleSpec;
  readonly panel: UiStyleSpec;
  /** Fill painted by the panel's background layer. */
  readonly material: UiStyleSpec['material'];
  readonly decoration: Decoration;
}

/**
 * Scrim from the theme's overlay policy (`null` = none) over `structure`, faded by `progress`;
 * `kit` when the theme has no overlay policy or leaves the scrim unspecified.
 */
export function policyBackdrop(
  design: DesignState,
  structure: UiStyleSpec,
  kit: UiStyleSpec,
  progress: number,
): UiStyleSpec {
  const policy = design.resolved.overlayPolicy();
  if (!policy || policy.scrim === undefined) return mergeStyleSpecs(structure, kit);
  if (policy.scrim === null)
    return mergeStyleSpecs(structure, { material: new SolidMaterial(transparentColor) });
  const [r, g, b] = policy.scrim.tint;
  const alpha = Number((policy.scrim.alpha * progress).toFixed(3));
  const material = new SolidMaterial(rgba(r, g, b, alpha));
  const blur = policy.scrim.blur;
  return mergeStyleSpecs(structure, {
    material: blur ? material.withBlur(blur * progress) : material,
  });
}

/** A bound `backdrop` slot wins over the overlay policy; a disabled one is transparent. */
function backdropOf(input: DialogDesignInput): UiStyleSpec {
  const skin = slotSkin(input.design.resolved.component(dialogContract.name), 'backdrop');
  if (skin.kind !== 'default') return surface(input.backdropStructure, {}, skin);
  return policyBackdrop(input.design, input.backdropStructure, input.kitBackdrop, input.progress);
}

/** Dialog skin from the theme's `dialog` contract and overlay policy. */
export function designDialog(input: DialogDesignInput): DialogDesign {
  const resolved = input.design.resolved;
  const component = resolved.component(dialogContract.name);
  const skin = slotSkin(component, 'surface');
  const panel = surface(input.structure, input.kitLook, skin);
  let material = input.kitMaterial;
  if (skin.kind === 'disabled') material = BARE_SKIN.material;
  else if (themed(skin)) {
    const fromPolicy = ['overlay', 'surface', 'card']
      .map((role) => resolved.material(role))
      .find((value) => value !== undefined);
    material =
      panel.material ??
      (fromPolicy === null ? BARE_SKIN.material : (fromPolicy ?? input.kitMaterial));
  }
  const { material: _painted, ...panelWithoutFill } = panel;
  const corner = panel.corners?.topLeft;
  const deco = decoration(slotSkin(component, 'decoration'), input.kitRim);
  return {
    backdrop: backdropOf(input),
    panel: panelWithoutFill,
    material,
    decoration:
      deco.rim && themed(skin) ? { ...deco, rim: { ...deco.rim, radiusPx: corner ?? 0 } } : deco,
  };
}

/** Title style bound by the theme's `dialog.title` slot, if any. */
export function dialogTitleStyle(design: DesignState | undefined): UiStyleSpec | undefined {
  if (!design) return undefined;
  const skin = slotSkin(design.resolved.component(dialogContract.name), 'title');
  return skin.kind === 'skin' ? skin.style : undefined;
}
