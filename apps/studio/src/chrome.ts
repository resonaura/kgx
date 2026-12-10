/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Studio chrome styles. The chrome always renders in the neutral Base theme, so every colour is a
 * token and every size is plain layout; nothing here depends on the theme being previewed.
 */

import { SolidMaterial, colorToken, insets, pct, px, type UiStyleSpec } from '@kazumigx/ir';

const line = { width: 1, style: 'solid', color: colorToken('border') } as const;

export const page: UiStyleSpec = {
  layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
  material: new SolidMaterial(colorToken('canvas')),
  typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
};

export const bar: UiStyleSpec = {
  layout: { padding: insets(10, 16), height: px(52) },
  material: new SolidMaterial(colorToken('surface')),
  border: { ...line, sides: { top: { width: 0 }, left: { width: 0 }, right: { width: 0 } } },
};

export const workspace: UiStyleSpec = {
  layout: { flexGrow: 1, minHeight: px(0), alignItems: 'stretch' },
};

export const panel = (side: 'left' | 'right'): UiStyleSpec => ({
  layout: { width: px(272), padding: insets(16), overflowY: 'auto', flexShrink: 0 },
  material: new SolidMaterial(colorToken('surface')),
  typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
  border: {
    ...line,
    width: 0,
    sides: { [side === 'left' ? 'right' : 'left']: { width: 1 } },
  },
});

export const stage: UiStyleSpec = {
  layout: { flexGrow: 1, minWidth: px(0), padding: insets(16), overflow: 'hidden' },
};

export const frame: UiStyleSpec = {
  layout: { flexGrow: 1, minHeight: px(0), position: 'relative', overflow: 'hidden' },
  border: line,
  corners: { topLeft: 8, topRight: 8, bottomLeft: 8, bottomRight: 8, shape: 'round' },
};

export const code: UiStyleSpec = {
  layout: { padding: insets(8), maxHeight: px(320), overflowY: 'auto' },
  material: new SolidMaterial(colorToken('surfaceSecondary')),
  typography: { fontFamily: 'mono', size: 11 },
  corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
};
