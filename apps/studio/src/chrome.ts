/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * The few sizes the Studio sets itself. Everything else (toolbar, sidebars, cards) is library
 * layout in the neutral Base theme.
 */

import { SolidMaterial, colorToken, insets, pct, px, type UiStyleSpec } from '@kgx/ir';

export const page: UiStyleSpec = {
  layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
  material: new SolidMaterial(colorToken('canvas')),
  typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
};

export const workspace: UiStyleSpec = {
  layout: { flexGrow: 1, minHeight: px(0) },
};

export const stage: UiStyleSpec = {
  layout: { minWidth: px(0), minHeight: px(0), padding: insets(12), overflow: 'hidden' },
};

export const frame: UiStyleSpec = {
  layout: { height: pct(100), minHeight: px(0), position: 'relative', overflow: 'hidden' },
  border: { width: 1, style: 'solid', color: colorToken('border') },
  corners: { topLeft: 8, topRight: 8, bottomLeft: 8, bottomRight: 8, shape: 'round' },
};

export const code: UiStyleSpec = {
  layout: { padding: insets(8), maxHeight: px(320), overflowY: 'auto' },
  material: new SolidMaterial(colorToken('surfaceSecondary')),
  typography: { fontFamily: 'mono', size: 11 },
  corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
};
