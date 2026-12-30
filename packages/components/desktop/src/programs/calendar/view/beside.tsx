/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, mixColor, px, SolidMaterial } from '@kgx/ir';
import type { HostBounds } from '@kgx/host';
import { Box } from '@kgx/ui';

const GAP = 10;
const EDGE = 10;
export const CARD = 292;

/** Where a card lies beside something in an area: right of it, left of it, or else over its end. */
export function placeBeside(
  area: HostBounds,
  of: HostBounds | null,
  card: { readonly width: number; readonly height: number },
): { readonly left: number; readonly top: number } {
  const within = (at: number, size: number, room: number): number =>
    Math.max(EDGE, Math.min(at, room - size - EDGE));
  if (!of) return { left: within(area.width, card.width, area.width), top: EDGE };
  const [x, y] = [of.x - area.x, of.y - area.y];
  const right = x + of.width + GAP;
  const left = x - GAP - card.width;
  const fits = right + card.width + EDGE <= area.width;
  return {
    left: within(fits || left < EDGE ? right : left, card.width, area.width),
    top: within(y - EDGE, card.height, area.height),
  };
}

/** A card beside an event. It keeps within the days, and is drawn once its place is known. */
export function Beside({
  label,
  area,
  of,
  children,
}: {
  readonly label: string;
  readonly area: HostBounds;
  readonly of: HostBounds | null;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const [height, setHeight] = React.useState(0);
  const width = Math.min(CARD, area.width - 2 * EDGE);
  const { left, top } = placeBeside(area, of, { width, height });
  return (
    <Box
      role="dialog"
      ariaLabel={label}
      onLayout={(size) => setHeight(size.height)}
      style={{
        layout: {
          position: 'absolute',
          zIndex: 40,
          inset: { left: px(left), top: px(top) },
          display: 'flex',
          direction: 'column',
          gap: px(9),
          width: px(width),
          padding: insets(12, 14),
        },
        opacity: height > 0 ? 1 : 0,
        corners: corners(16, 'superellipse', 1.4),
        // Nothing of the days behind it is seen through.
        material: new SolidMaterial(
          mixColor(colorToken('canvas'), colorToken('textPrimary'), 0.045),
        ),
        border: { width: 1, style: 'solid', color: colorToken('border') },
        shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 28, color: colorToken('shadow') }],
      }}
    >
      {children}
    </Box>
  );
}
