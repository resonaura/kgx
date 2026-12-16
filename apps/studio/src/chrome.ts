/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * The few sizes the Studio sets itself. Everything else (toolbar, split view, cards, controls)
 * is library layout resolved against the active Studio theme.
 */

import {
  SolidMaterial,
  colorToken,
  insets,
  pct,
  px,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';

export const page: UiStyleSpec = {
  layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
  material: new SolidMaterial(colorToken('canvas')),
  typography: { fontFamily: 'sans', color: colorToken('textPrimary') },
};

export const viewport: UiStyleSpec = {
  layout: { width: pct(100), height: pct(100), position: 'relative', overflow: 'hidden' },
};

export const stage: UiStyleSpec = {
  layout: {
    flexGrow: 1,
    width: pct(100),
    minWidth: px(0),
    minHeight: px(0),
    overflow: 'hidden',
  },
};

export const split: UiStyleSpec = {
  layout: { flexGrow: 1, width: pct(100), height: pct(100), minHeight: px(0) },
};

export const frame: UiStyleSpec = {
  layout: {
    height: pct(100),
    width: pct(100),
    minHeight: px(0),
    position: 'relative',
    overflow: 'hidden',
  },
};

export const bottomBar: UiStyleSpec = {
  layout: { flexShrink: 0, width: pct(100), padding: insets(8, 16) },
  material: new SolidMaterial(colorToken('surfaceSecondary')),
  border: {
    width: 0,
    style: 'solid',
    color: transparentColor,
    sides: { top: { width: 1, color: colorToken('borderSubtle') } },
  },
};

export const code: UiStyleSpec = {
  layout: { padding: insets(8), maxHeight: px(320), overflowY: 'auto' },
  material: new SolidMaterial(colorToken('surfaceSecondary')),
  typography: { fontFamily: 'mono', size: 11 },
  corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
};
