/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct } from '@kgx/ir';
import { Box, CanvasSurface } from '@kgx/ui';

/** Draws into the canvas until the returned function is called. */
export type AttachPreview = (canvas: HTMLCanvasElement) => () => void;

export interface LivePreviewProps {
  readonly attach: AttachPreview;
  /** Size of the picture itself. It fills the box it is in. */
  readonly width: number;
  readonly height: number;
  readonly ariaLabel?: string;
}

/**
 * A picture that a service draws, such as the camera. The canvas comes from the renderer, so it is
 * an element of the page in a browser and a texture in the engine.
 */
export function LivePreview({
  attach,
  width,
  height,
  ariaLabel,
}: LivePreviewProps): React.ReactElement {
  const [canvas, setCanvas] = React.useState<HTMLCanvasElement | null>(null);
  const ready = React.useCallback((node: unknown) => {
    const drawable = typeof HTMLCanvasElement !== 'undefined' && node instanceof HTMLCanvasElement;
    setCanvas(drawable ? node : null);
  }, []);
  React.useEffect(() => (canvas ? attach(canvas) : undefined), [attach, canvas]);
  return (
    <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
      <CanvasSurface
        contextKind="2d"
        width={width}
        height={height}
        ariaHidden={!ariaLabel}
        ariaLabel={ariaLabel}
        onCanvasReady={ready}
        style={{
          layout: { display: 'block', width: pct(100), height: pct(100) },
          pointerEvents: 'none',
        }}
      />
    </Box>
  );
}
