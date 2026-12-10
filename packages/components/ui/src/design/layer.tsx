/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import * as React from 'react';
import { insets, mergeStyleSpecs } from '@kazumigx/ir';
import { Box } from '../primitives/elements.js';
import { GlassRim } from '../primitives/glass-rim.js';
import type { Decoration } from './apply.js';

/** Paints a contract's `decoration` slot above content; it never receives input. */
export function DecorationLayer({
  decoration,
}: {
  readonly decoration: Decoration;
}): React.ReactElement | null {
  const { rim, overlay } = decoration;
  if (!rim && !overlay) return null;
  return (
    <>
      {overlay && (
        <Box
          ariaHidden
          dataKind="decoration"
          style={mergeStyleSpecs(
            { layout: { position: 'absolute', inset: insets(0) }, corners: overlay.corners },
            overlay,
            { pointerEvents: 'none' },
          )}
        />
      )}
      {rim && <GlassRim {...rim} />}
    </>
  );
}
