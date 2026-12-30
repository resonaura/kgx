/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle } from '@kgx/host';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { boxAt, type DockSide } from './geometry.js';
import { layoutOf } from './layout.js';
import type { useSeparatorResize } from './pointer.js';

type LayerRef = (handle: HostMotionLayerHandle | null) => void;

/** The line between two groups of tiles. Drawn across the dock, it changes the size of the tiles. */
export function Separator({
  side,
  left,
  width,
  tile,
  top,
  height,
  drawn,
  layerRef,
  handlers,
}: {
  readonly side: DockSide;
  readonly left: number;
  readonly width: number;
  readonly tile: number;
  readonly top: number;
  readonly height: number;
  readonly drawn: number;
  readonly layerRef: LayerRef;
  readonly handlers: ReturnType<typeof useSeparatorResize>['handlers'];
}): React.ReactElement {
  const hit = Math.max(width, 12) * drawn;
  const [thick, long] = [px(drawn), px(tile * 0.76 * drawn)];
  // Placed like a tile so the same scale puts the hit strip and hairline at rest size.
  const at = boxAt(
    side,
    height,
    left + (width - hit) / 2,
    top + (tile - height * drawn) / 2,
    hit,
    height * drawn,
  );
  return (
    <Box
      role="separator"
      motionLayer={{ x: 0, y: 0, scale: 1, scaleDivisor: drawn }}
      motionLayerRef={layerRef}
      {...(handlers ?? {})}
      style={{
        layout: {
          ...layoutOf(at),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        ...(handlers
          ? { cursor: side === 'bottom' ? ('ns-resize' as const) : ('ew-resize' as const) }
          : {}),
      }}
    >
      <Box
        ariaHidden
        style={{
          layout:
            side === 'bottom' ? { width: thick, height: long } : { width: long, height: thick },
          corners: corners(999, 'round'),
          material: new SolidMaterial(colorToken('textPrimary', 0.24)),
          pointerEvents: 'none',
        }}
      />
    </Box>
  );
}

/** The dot at the edge of the screen under a program that runs. */
export function RunningDot({
  side,
  middle,
  height,
  part,
  layerRef,
}: {
  readonly side: DockSide;
  readonly middle: number;
  readonly height: number;
  readonly part: number;
  readonly layerRef: LayerRef;
}): React.ReactElement {
  const size = 4 * part;
  const at = boxAt(side, height, middle - size / 2, height - 5 * part - size, size, size);
  return (
    <Box
      ariaHidden
      dataKind="dock-dot"
      motionLayer={{ x: 0, y: 0, opacity: 1 }}
      motionLayerRef={layerRef}
      style={{
        layout: layoutOf(at),
        corners: corners(999, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.8)),
        pointerEvents: 'none',
      }}
    />
  );
}
