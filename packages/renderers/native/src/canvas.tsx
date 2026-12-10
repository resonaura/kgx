/* @jsxImportSource @kgx/react */
/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { StyleDesc } from '@kgx/react';
import type { HostCanvasProps } from '@kgx/host';

export const CANVAS_MISSING_MESSAGE =
  'KGX renderer: canvases need @kgx/renderer-canvas; spread KGX_CANVAS_HOST into the content host.';
let warned = false;

/**
 * Canvas leaf when `@kgx/renderer-canvas` is not composed in: keeps the canvas's layout box empty
 * and warns once, instead of pulling Skia and native OpenGL into every app.
 */
export function KgxCanvasMissing({
  canvas,
  style,
}: {
  readonly canvas: HostCanvasProps;
  readonly style: StyleDesc;
}) {
  if (!warned) {
    warned = true;
    console.warn(CANVAS_MISSING_MESSAGE);
  }
  return <div testId={canvas.id} aria-label={canvas.ariaLabel} style={style} />;
}
