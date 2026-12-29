/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss, type HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, px, SolidMaterial, type ColorValue } from '@kgx/ir';
import { Box, Canvas, useKgxUi } from '@kgx/ui';
import type { MarkupPoint, RgbHistogram } from '../../viewer/types.js';

/** As wide as the panel lets it be, and the part of it where something is drawn. */
export const GRAPH = 236;
const PAD = 7;
export const FIELD = GRAPH - 2 * PAD;

type Css = (color: ColorValue) => string;
export type Drawing = (ctx: CanvasRenderingContext2D, css: Css) => void;

/** The colours of the theme for a canvas, which knows no tokens. */
export function useCss(): Css {
  const { theme } = useKgxUi();
  return React.useCallback((color) => resolveColorToCss(color, theme, false), [theme]);
}

/** How often each value is in the photo, as a hill behind a curve. */
export function drawHill(
  ctx: CanvasRenderingContext2D,
  { peak }: RgbHistogram,
  bins: Uint32Array,
  color: string,
  width: number,
  height: number,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, height);
  bins.forEach((count, at) =>
    ctx.lineTo((at / 63) * width, height - Math.min(1, count / peak) * height * 0.92),
  );
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();
}

/** A field that is drawn and pulled at. Places in it are 0..1 from its left upper corner. */
export function Graph({
  label,
  height,
  draw,
  onHold,
  onPull,
  onLetGo,
}: {
  readonly label: string;
  readonly height: number;
  readonly draw: Drawing;
  /** Tells whether something was taken. */
  readonly onHold: (at: MarkupPoint) => boolean;
  readonly onPull: (at: MarkupPoint) => void;
  readonly onLetGo: () => void;
}): React.ReactElement {
  const css = useCss();
  const held = React.useRef(false);
  const whole = height + 2 * PAD;
  const placeOf = ({ clientX, clientY, rect }: HostSurfacePointerEvent): MarkupPoint => ({
    x: ((clientX - rect.left) / Math.max(1, rect.width)) * (GRAPH / FIELD) - PAD / FIELD,
    y: ((clientY - rect.top) / Math.max(1, rect.height)) * (whole / height) - PAD / height,
  });
  const release = (): void => {
    if (held.current) onLetGo();
    held.current = false;
  };
  const paint = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      ctx.clearRect(0, 0, GRAPH, whole);
      ctx.save();
      // What lies on the edge of the field is seen as a whole.
      ctx.translate(PAD, PAD);
      draw(ctx, css);
      ctx.restore();
    },
    [draw, css, whole],
  );
  return (
    <Box
      onPointerDownEvent={(event) => {
        event.setPointerCapture();
        held.current = onHold(placeOf(event));
      }}
      onPointerMoveEvent={(event) => {
        if (held.current) onPull(placeOf(event));
      }}
      onPointerUpEvent={release}
      onPointerCancel={release}
      style={{
        layout: { width: px(GRAPH), height: px(whole), overflow: 'hidden' },
        corners: corners(8, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.06)),
      }}
    >
      <Canvas
        width={GRAPH}
        height={whole}
        onDraw={paint}
        aria-label={label}
        style={{ layout: { width: px(GRAPH), height: px(whole) } }}
      />
    </Box>
  );
}
