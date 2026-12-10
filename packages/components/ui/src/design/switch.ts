/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { switchContract } from '@kazumigx/contracts';
import {
  SolidMaterial,
  colorToken,
  corners,
  insets,
  px,
  type CornerRadius,
  type UiStyleSpec,
} from '@kazumigx/ir';
import { decoration, surface, type Decoration } from './apply.js';
import type { DesignState } from './resolve.js';
import { intentSelection, slotSkin } from './slots.js';

export interface SwitchDesign {
  readonly track: UiStyleSpec;
  /** Corners for the on-state fill layer, matching the track. */
  readonly fillCorners: CornerRadius;
  readonly thumb: UiStyleSpec;
  readonly decoration: Decoration;
  /** The drag lens is glass decoration: shown only while the decoration slot is not disabled. */
  readonly lens: boolean;
}

const PILL = corners(999, 'round');

/**
 * Switch skin from the theme's `switch` contract. Slots resolve with `{ state: 'on' | 'off' }`.
 * `thumbColor` is the kit's contrast-aware thumb fill, used when the theme leaves the thumb absent.
 */
export function designSwitch(
  design: DesignState,
  checked: boolean,
  thumbColor: UiStyleSpec['material'],
  thumbShadows: UiStyleSpec['shadows'],
): SwitchDesign {
  const component = design.resolved.component(switchContract.name);
  const selection = intentSelection(component, { state: checked ? 'on' : 'off' });
  const track = surface(
    {
      layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
      pointerEvents: 'none',
    },
    { material: new SolidMaterial(colorToken('switchTrack')), corners: PILL },
    slotSkin(component, 'track', selection),
  );
  const thumb = surface(
    { layout: { position: 'absolute', inset: { top: px(0), left: px(0) } }, pointerEvents: 'none' },
    { material: thumbColor, corners: PILL, shadows: thumbShadows },
    slotSkin(component, 'thumb', selection),
  );
  const decoSkin = slotSkin(component, 'decoration', selection);
  return {
    track,
    fillCorners: track.corners ?? corners(0, 'round'),
    thumb,
    decoration: decoration(decoSkin, {
      preset: 'pill',
      radiusPx: 999,
      continuous: false,
      opacity: 0.48,
    }),
    lens: decoSkin.kind !== 'disabled',
  };
}
