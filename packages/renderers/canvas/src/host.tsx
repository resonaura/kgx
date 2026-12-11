/* @jsxImportSource @kgx/react */
/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { UiContentHost } from '@kgx/host';
import { styleFor } from '@kgx/renderer-native';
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
