/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Generic contract-slot styling for kit components. Without a `design`, every call returns the
 * kit's own value unchanged (same object), so the Haus output cannot drift.
 */

import * as React from 'react';
import {
  mergeStyleSpecs,
  type GlassRimStyle,
  type UiInteractiveStateStyle,
  type UiStyleSpec,
} from '@kazumigx/ir';
import type { ResolvedComponent } from '@kazumigx/theme';
import { useHausUi } from '../primitives/context.js';
import { GlassRim } from '../primitives/glass-rim.js';
import { BARE_SKIN, decoration, withPolicyMaterial, type Decoration } from './apply.js';
import type { DesignState } from './resolve.js';
import { intentSelection, slotSkin, type SlotSkin, type VariantSelection } from './slots.js';
import { DecorationLayer } from './layer.js';
import { policyBackdrop } from './dialog.js';

/** Properties that make up a slot's look; everything else is structure the component needs. */
type LookKey = 'material' | 'border' | 'corners' | 'shadows' | 'shadowPulse' | 'glassRim' | 'mask';

function stateStructure(state: UiInteractiveStateStyle | undefined) {
  if (!state) return undefined;
  const { material: _m, border: _b, shadows: _s, shadowPulse: _p, glassRim: _g, ...rest } = state;
  return Object.keys(rest).length > 0 ? rest : undefined;
}

/** Strips the look from a kit style, keeping layout, typography, opacity, motion and behaviour. */
export function structureOf(style: UiStyleSpec): Omit<UiStyleSpec, LookKey> {
  const {
    material: _m,
    border: _b,
    corners: _c,
    shadows: _s,
    shadowPulse: _p,
    glassRim: _g,
    mask: _k,
    ...rest
  } = style;
  if (!rest.states) return rest;
  const states = {
    hover: stateStructure(rest.states.hover),
    pressed: stateStructure(rest.states.pressed),
    focus: stateStructure(rest.states.focus),
    disabled: stateStructure(rest.states.disabled),
    selected: stateStructure(rest.states.selected),
  };
  return { ...rest, states };
}

export interface Skin {
  /** The active design, or undefined (kit look). */
  readonly design: DesignState | undefined;
  /**
   * Style for one slot. Bound: kit structure + theme style (+ material from `roles` when the theme
   * gives none). Disabled: kit structure, bare. Absent: the kit style as is.
   */
  style(slot: string, kit: UiStyleSpec, roles?: readonly string[]): UiStyleSpec;
  /** Two-layer surfaces: the frame (border, corners, shadows) without the theme's fill. */
  frame(slot: string, kit: UiStyleSpec): UiStyleSpec;
  /** Two-layer surfaces: the fill layer (theme material or policy `roles`, theme corners). */
  fill(slot: string, kit: UiStyleSpec, roles?: readonly string[]): UiStyleSpec;
  /** Glass rim for a decoration slot: the kit rim, the theme's rim, or null. */
  rim(slot: string, kit: GlassRimStyle): GlassRimStyle | null;
  /** Full decoration (rim and/or overlay style). */
  decoration(slot: string, kit: GlassRimStyle | null): Decoration;
  /** False when the theme disabled the slot (e.g. a drag lens on a decoration slot). */
  enabled(slot: string): boolean;
  /** How the theme treats a slot: `default` keeps the kit look. */
  kind(slot: string): SlotSkin['kind'];
  /**
   * Modal backdrop: a bound/disabled `backdrop` slot, else the theme's overlay-policy scrim faded
   * by `progress`, else the kit scrim.
   */
  backdrop(kit: UiStyleSpec, progress: number): UiStyleSpec;
  /** The same component with more intents (per-row state or tone inside a list). */
  with(intents: VariantSelection): Skin;
}

const KIT_SKIN: Skin = {
  design: undefined,
  style: (_slot, kit) => kit,
  frame: (_slot, kit) => kit,
  fill: (_slot, kit) => kit,
  rim: (_slot, kit) => kit,
  decoration: (_slot, kit) => ({ rim: kit }),
  enabled: () => true,
  kind: () => 'default',
  backdrop: (kit) => kit,
  with: () => KIT_SKIN,
};

export function createSkin(
  design: DesignState,
  component: ResolvedComponent,
  intents: VariantSelection,
): Skin {
  const selection = intentSelection(component, intents);
  return {
    design,
    style(slot, kit, roles = []) {
      const skin = slotSkin(component, slot, selection);
      if (skin.kind === 'default') return kit;
      if (skin.kind === 'disabled') return mergeStyleSpecs(structureOf(kit), BARE_SKIN);
      const themed = mergeStyleSpecs(structureOf(kit), skin.style);
      return roles.length > 0 ? withPolicyMaterial(themed, design.resolved, roles) : themed;
    },
    frame(slot, kit) {
      const { material: _fill, ...frame } = this.style(slot, kit);
      return frame;
    },
    fill(slot, kit, roles = []) {
      const skin = slotSkin(component, slot, selection);
      if (skin.kind === 'default') return kit;
      if (skin.kind === 'disabled') return mergeStyleSpecs(structureOf(kit), BARE_SKIN);
      const filled = mergeStyleSpecs(structureOf(kit), {
        ...(skin.style.material ? { material: skin.style.material } : {}),
        ...(skin.style.corners ? { corners: skin.style.corners } : {}),
      });
      return withPolicyMaterial(filled, design.resolved, roles);
    },
    rim(slot, kit) {
      return decoration(slotSkin(component, slot, selection), kit).rim;
    },
    decoration(slot, kit) {
      return decoration(slotSkin(component, slot, selection), kit);
    },
    enabled(slot) {
      return slotSkin(component, slot, selection).kind !== 'disabled';
    },
    kind(slot) {
      return slotSkin(component, slot, selection).kind;
    },
    with(extra) {
      return createSkin(design, component, { ...intents, ...extra });
    },
    backdrop(kit, progress) {
      const skin = slotSkin(component, 'backdrop', selection);
      if (skin.kind !== 'default') return this.style('backdrop', kit);
      const { material: _kitScrim, ...structure } = kit;
      return policyBackdrop(design, structure, kit, progress);
    },
  };
}

/** Slot styling for one contracted component instance. */
export function useSkin(contract: string, intents: VariantSelection = {}): Skin {
  const { design } = useHausUi();
  if (!design) return KIT_SKIN;
  return createSkin(design, design.resolved.component(contract), intents);
}

/**
 * Drop-in for `<GlassRim …/>` on a decoration slot: renders the kit rim without a design, else
 * what the theme binds (its rim, an overlay, or nothing).
 */
export function SkinRim({
  skin,
  slot = 'decoration',
  ...kit
}: GlassRimStyle & { readonly skin: Skin; readonly slot?: string }): React.ReactElement | null {
  if (!skin.design) return <GlassRim {...kit} />;
  return <DecorationLayer decoration={skin.decoration(slot, kit)} />;
}

/** Spreads a style-level `glassRim` only when there is one (no key at all otherwise). */
export function rimStyle(rim: GlassRimStyle | null): { glassRim?: GlassRimStyle } {
  return rim ? { glassRim: rim } : {};
}
