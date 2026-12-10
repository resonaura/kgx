/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import {
  SolidMaterial,
  mergeStyleSpecs,
  transparentColor,
  type ColorValue,
  type GlassRimStyle,
  type LengthValue,
  type UiStyleSpec,
} from '@kazumigx/ir';
import type { ResolvedTheme } from '@kazumigx/theme';
import type { SlotSkin } from './slots.js';

/** No fill, border, or shadow: what a disabled surface slot leaves behind. */
export const BARE_SKIN: UiStyleSpec = {
  material: new SolidMaterial(transparentColor),
  border: { width: 0, style: 'none', color: transparentColor },
  shadows: [],
};

export function pxOf(length: LengthValue | 'auto' | undefined): number | undefined {
  return typeof length === 'object' && length.unit === 'px' ? length.value : undefined;
}

/** Solid color of a style's fill, when it has one. */
export function solidColorOf(style: UiStyleSpec): ColorValue | undefined {
  const material = style.material;
  if (!material) return undefined;
  if (material instanceof SolidMaterial) return material.color;
  return 'kind' in material && material.kind === 'solid' && 'color' in material
    ? material.color
    : undefined;
}

/**
 * Applies a surface slot over `structure` (layout the component needs to work):
 * - absent: the theme's own base (`themeBase`, e.g. its recipe) if any, else the kit's look;
 * - bound: the slot style patches the theme's base and replaces the kit's look;
 * - disabled: structure only, with no fill, border, or shadow.
 */
export function surface(
  structure: UiStyleSpec,
  kitLook: UiStyleSpec,
  skin: SlotSkin,
  themeBase?: UiStyleSpec,
): UiStyleSpec {
  if (skin.kind === 'disabled') return mergeStyleSpecs(structure, BARE_SKIN);
  if (skin.kind === 'skin') return mergeStyleSpecs(structure, themeBase, skin.style);
  return mergeStyleSpecs(structure, themeBase ?? kitLook);
}

/** True when the theme, not the kit, decides the slot's look. */
export function themed(skin: SlotSkin, themeBase?: UiStyleSpec): boolean {
  return skin.kind === 'skin' || themeBase !== undefined;
}

/**
 * Fills a missing material from the theme's material policy, trying `roles` in order. A role set to
 * `null` means "explicitly none" (transparent); unknown roles are skipped.
 */
export function withPolicyMaterial(
  style: UiStyleSpec,
  resolved: ResolvedTheme,
  roles: readonly string[],
): UiStyleSpec {
  if (style.material) return style;
  for (const role of roles) {
    const material = resolved.material(role);
    if (material === undefined) continue;
    return mergeStyleSpecs(style, { material: material ?? new SolidMaterial(transparentColor) });
  }
  return style;
}

/**
 * Disabled controls: a theme expresses its own look through `states.disabled`; otherwise the kit
 * dims the control. Interactive hover/pressed states never apply while disabled.
 */
export function disabledLook(style: UiStyleSpec, disabled: boolean, opacity: number): UiStyleSpec {
  if (!disabled) return style;
  const own = style.states?.disabled;
  const base = mergeStyleSpecs(style, { cursor: 'default' });
  const { states: _states, ...rest } = base;
  const kept = { ...rest, ...(own ? { states: { disabled: own } } : {}) };
  if (own) {
    return mergeStyleSpecs(kept, {
      ...(own.opacity !== undefined ? { opacity: own.opacity } : {}),
      ...(own.material ? { material: own.material } : {}),
      ...(own.border ? { border: own.border } : {}),
      ...(own.shadows ? { shadows: own.shadows } : {}),
      ...(own.textColor ? { typography: { ...kept.typography, color: own.textColor } } : {}),
    });
  }
  return mergeStyleSpecs(kept, { opacity });
}

/**
 * Busy (loading) controls: no hover/pressed feedback, and no disabled look either, although the
 * host element is natively disabled while busy (renderers apply `states.disabled` to it).
 */
export function withoutInteraction(style: UiStyleSpec): UiStyleSpec {
  if (!style.states) return style;
  const { hover: _hover, pressed: _pressed, disabled: _disabled, ...kept } = style.states;
  return { ...style, states: kept };
}

export interface Decoration {
  /** Glass rim to mount, or null for none. */
  readonly rim: GlassRimStyle | null;
  /** Style-only decoration painted as a non-interactive overlay above content. */
  readonly overlay?: UiStyleSpec;
}

/** Decoration slot: the theme's rim/overlay, nothing when disabled, else the kit default rim. */
export function decoration(skin: SlotSkin, kitRim: GlassRimStyle | null): Decoration {
  if (skin.kind === 'disabled') return { rim: null };
  if (skin.kind === 'default') return { rim: kitRim };
  const hasStyle = Object.keys(skin.style).length > 0;
  return {
    rim: skin.rim ? { ...kitRim, ...skin.rim } : null,
    ...(hasStyle ? { overlay: skin.style } : {}),
  };
}
