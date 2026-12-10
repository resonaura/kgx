/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { BUILTIN_EFFECT_ALIASES, glassRimEffect } from '@kazumigx/effects';
import type { ColorValue, GlassRimPresetName, GlassRimStyle, UiStyleSpec } from '@kazumigx/ir';
import type { ResolvedComponent, SlotBinding } from '@kazumigx/theme';

/**
 * What the kit draws for one contract slot of the active KGX theme.
 *
 * - `default`: the theme leaves the slot absent (or binds something the kit cannot draw, see
 *   `unsupported`); the kit draws its own default skin with the theme's palette.
 * - `disabled`: the theme turned the slot off; the kit draws structure only (or nothing for
 *   decoration).
 * - `skin`: the theme's style replaces the kit's default skin; `rim` is set when the theme bound
 *   the glass-rim effect.
 */
export type SlotSkin =
  | { readonly kind: 'default'; readonly unsupported?: SlotBinding['kind'] | 'effect' }
  | { readonly kind: 'disabled' }
  | { readonly kind: 'skin'; readonly style: UiStyleSpec; readonly rim?: GlassRimStyle };

export type VariantSelection = Readonly<Record<string, string | undefined>>;

const DEFAULT: SlotSkin = { kind: 'default' };
const DISABLED: SlotSkin = { kind: 'disabled' };
const RIM_PRESETS: readonly GlassRimPresetName[] = [
  'panel',
  'dock',
  'pill',
  'card',
  'medium',
  'control',
  'circle',
];

function isGlassRim(id: string): boolean {
  return id === glassRimEffect.id || BUILTIN_EFFECT_ALIASES[id] === glassRimEffect.id;
}

function isPreset(value: unknown): value is GlassRimPresetName {
  return RIM_PRESETS.some((preset) => preset === value);
}

function isColorValue(value: unknown): value is ColorValue {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

/** Converts validated glass-rim effect params into the renderer-neutral `GlassRimStyle`. */
export function rimFromParams(params: Readonly<Record<string, unknown>>): GlassRimStyle {
  const { preset, radiusPx, opacity, tintColor, continuous, variant } = params;
  return {
    ...(isPreset(preset) ? { preset } : {}),
    ...(typeof radiusPx === 'number' && radiusPx > 0 ? { radiusPx } : {}),
    ...(typeof opacity === 'number' ? { opacity } : {}),
    ...(isColorValue(tintColor) ? { tintColor } : {}),
    ...(typeof continuous === 'boolean' ? { continuous } : {}),
    ...(variant === 'card' || variant === 'panel' ? { variant } : {}),
  };
}

function skinOf(binding: SlotBinding): SlotSkin {
  switch (binding.kind) {
    case 'style':
      return { kind: 'skin', style: binding.style };
    case 'material':
      return { kind: 'skin', style: { material: binding.material } };
    case 'effect':
      if (isGlassRim(binding.effect.effect.id))
        return {
          kind: 'skin',
          style: binding.style ?? {},
          rim: rimFromParams(binding.effect.params),
        };
      // Effects other than the glass rim have no kit renderer yet; the binding's style is their
      // declared fallback, and without one the kit keeps its default.
      return binding.style
        ? { kind: 'skin', style: binding.style }
        : { kind: 'default', unsupported: 'effect' };
    case 'asset':
    case 'component':
      return { kind: 'default', unsupported: binding.kind };
  }
}

/** Resolves one contract slot of `component` for the component-variant `selection`. */
export function slotSkin(
  component: ResolvedComponent | undefined,
  slot: string,
  selection: VariantSelection = {},
): SlotSkin {
  if (!component) return DEFAULT;
  const resolution = component.slot(slot, selection);
  if (resolution.state === 'absent') return DEFAULT;
  if (resolution.state === 'disabled') return DISABLED;
  return skinOf(resolution.binding);
}

/** The theme recipe's style for `selection`, ignoring axes or options the recipe does not declare. */
export function recipeStyle(
  component: ResolvedComponent | undefined,
  selection: VariantSelection,
): UiStyleSpec | undefined {
  const recipe = component?.recipe;
  if (!recipe) return undefined;
  const known: Record<string, string> = {};
  for (const axis of recipe.axes()) {
    const option = selection[axis];
    if (option !== undefined && option in recipe.variants[axis]) known[axis] = option;
  }
  return recipe.resolve(known);
}

/**
 * Kit intents → selection used for recipes and slot variants: the intents themselves plus the
 * theme's translation of them (translated axes win).
 */
export function intentSelection(
  component: ResolvedComponent | undefined,
  intents: VariantSelection,
): VariantSelection {
  return component ? { ...intents, ...component.select(intents) } : intents;
}

/** True when the theme styles `axis=option` itself (mapped intent or a matching recipe option). */
export function themeHandles(
  component: ResolvedComponent | undefined,
  axis: string,
  option: string,
): boolean {
  if (!component) return false;
  const selected = component.select({ [axis]: option });
  const passedThrough = Object.keys(selected).length === 1 && selected[axis] === option;
  if (!passedThrough) return true;
  const options = component.recipe?.variants[axis];
  return options !== undefined && option in options;
}
