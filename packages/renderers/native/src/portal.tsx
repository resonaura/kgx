/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PortalPort } from '@kgx/host';
import { KgxLayerContent } from './bubble.js';

/**
 * A layer of the size of the window, painted after the page. The engine places what is fixed in
 * its parent, so a dialog that a component deep in the page opens would stay inside of it. Menus
 * are above such a layer, and a notice above both lets the page under it be used.
 */
export const kgxPortal: PortalPort = (node, { modal = true } = {}) => (
  <anchored
    fill="window"
    deferred
    priority={modal ? 0 : 2}
    occlude={modal}
    style={{
      display: 'flex',
      backgroundColor: 'transparent',
      ...(modal ? {} : { pointerEvents: 'none' }),
    }}
  >
    <KgxLayerContent>{node}</KgxLayerContent>
  </anchored>
);
