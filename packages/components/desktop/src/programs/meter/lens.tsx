/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, corners, px } from '@kgx/ir';
import { Box, Canvas, useKgxUi } from '@kgx/ui';
import type { ScreenState } from '../../core/screen/port.js';
import { LENS, type Zoom } from './color.js';
import type { Reading } from './session.js';

/** A pixel in the space that its numbers are of. */
function cssOf(space: ScreenState['space'], r = 0, g = 0, b = 0): string {
  if (space === 'srgb') return `rgb(${r}, ${g}, ${b})`;
  return `color(display-p3 ${r / 255} ${g / 255} ${b / 255})`;
}

/** The pixels around the place, each as large as it is asked for, and the opening on them. */
export function Lens({
  reading,
  zoom,
  aperture,
  space,
  label,
}: {
  readonly reading: Reading | null;
  readonly zoom: Zoom;
  readonly aperture: number;
  readonly space: ScreenState['space'];
  readonly label: string;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const css = (token: Parameters<typeof colorToken>[0], alpha?: number): string =>
        resolveColorToCss(colorToken(token, alpha), theme, false);
      ctx.fillStyle = css('border');
      ctx.fillRect(0, 0, LENS, LENS);
      if (!reading) return;
      const { width, height, pixels } = reading.picture;
      // One colour that the system has given fills all of it.
      const side = width === 1 ? LENS : zoom;
      const from = (LENS - width * side) / 2;
      for (let y = 0; y < height; y += 1)
        for (let x = 0; x < width; x += 1) {
          const at = (y * width + x) * 4;
          if (pixels[at + 3] === 0) continue;
          // What is alike beside each other is one stroke.
          let end = x + 1;
          while (
            end < width &&
            pixels[(y * width + end) * 4] === pixels[at] &&
            pixels[(y * width + end) * 4 + 1] === pixels[at + 1] &&
            pixels[(y * width + end) * 4 + 2] === pixels[at + 2] &&
            pixels[(y * width + end) * 4 + 3] !== 0
          )
            end += 1;
          ctx.fillStyle = cssOf(space, pixels[at], pixels[at + 1], pixels[at + 2]);
          ctx.fillRect(from + x * side, from + y * side, (end - x) * side, side);
          x = end - 1;
        }
      if (width === 1) return;
      const box = aperture * zoom;
      const edge = (LENS - box) / 2;
      // It is seen on every colour: dark with light around it.
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'white';
      ctx.strokeRect(edge - 1.5, edge - 1.5, box + 3, box + 3);
      ctx.strokeStyle = 'black';
      ctx.strokeRect(edge - 0.5, edge - 0.5, box + 1, box + 1);
    },
    [reading, zoom, aperture, space, theme],
  );
  return (
    <Box
      role="img"
      ariaLabel={label}
      style={{
        layout: { width: px(LENS), height: px(LENS), flexShrink: 0, overflow: 'hidden' },
        corners: corners(12, 'superellipse', 1.4),
        border: { width: 1, color: colorToken('border') },
      }}
    >
      <Canvas width={LENS} height={LENS} onDraw={draw} />
    </Box>
  );
}
