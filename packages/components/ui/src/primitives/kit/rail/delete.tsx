/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { useKgxUi } from '../../context.js';
import { Box, Pressable } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';

const SIZE = 18;

/** Takes a choice out of its bar. It comes when the pointer is over the place, and goes with it. */
export function DeletePlace({
  shown,
  label,
  height,
  onDelete,
}: {
  readonly shown: boolean;
  readonly label: string;
  /** Of the place, in whose middle it is. */
  readonly height: number;
  readonly onDelete: () => void;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const gone = { opacity: 0, scale: viewport.reducedMotion ? 1 : 0.6 };
  return (
    <Box
      // A press here is not the beginning of a drag of the lens.
      onPointerDownEvent={(event) => event.stopPropagation?.()}
      motion={{
        initial: gone,
        animate: shown ? { opacity: 1, scale: 1 } : gone,
        durationMs: 140,
        ease: [0.2, 0.8, 0.2, 1],
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px((height - SIZE) / 2), top: px((height - SIZE) / 2) },
          width: px(SIZE),
          height: px(SIZE),
          zIndex: 2,
        },
        pointerEvents: shown ? 'auto' : 'none',
      }}
    >
      <Pressable
        ariaLabel={label}
        // From the keyboard the Delete key of the choice itself does this.
        tabIndex={-1}
        onActivate={onDelete}
        style={{
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(SIZE),
            height: px(SIZE),
          },
          corners: corners(SIZE / 2, 'round'),
          material: new SolidMaterial(transparentColor),
          states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.16)) } },
        }}
      >
        <KgxIcon name="close" size={11} strokeWidth={2.2} />
      </Pressable>
    </Box>
  );
}
