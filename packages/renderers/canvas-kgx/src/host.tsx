/* @jsxImportSource @kazumigx/react */
/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { UiContentHost } from '@kazumigx/host';
import { styleFor } from '@kazumigx/renderer-native';
import { KgxCanvas } from './surface.js';

/**
 * The canvas leaf for the KGX engine renderer. Spread it after the base host:
 * `{ ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST }`.
 */
export const KGX_CANVAS_HOST = {
  renderCanvas: (props, context) => (
    <KgxCanvas canvas={props} style={styleFor(props.style, context)} />
  ),
} satisfies Pick<UiContentHost, 'renderCanvas'>;
