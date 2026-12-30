/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct } from '@kgx/ir';
import { Box, CanvasSurface, useKgxUi } from '@kgx/ui';
import { edgePicture, partEdge, type EdgeLook, type EdgePointer } from './edge.js';

const FADE_MS = 320;

interface PointerAt {
  readonly clientX: number;
  readonly clientY: number;
}

interface PixelCanvas extends HTMLCanvasElement {
  readonly presentPixels?: (width: number, height: number, pixels: Uint8Array) => void;
}

function show(canvas: PixelCanvas, width: number, height: number, pixels: Uint8Array): void {
  if (canvas.presentPixels) {
    canvas.presentPixels(width, height, pixels);
    return;
  }
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.createImageData(width, height);
  image.data.set(pixels);
  context.putImageData(image, 0, 0);
}

export interface EdgeLightProps extends EdgeLook {
  readonly on: boolean;
}

/**
 * A ring of light around the screen for the face in front of it. It parts around the pointer, so
 * what is under it can be read and pressed, and nothing runs while neither of them changes.
 */
export function EdgeLight({
  on,
  brightness,
  temperature,
  top = 0,
}: EdgeLightProps): React.ReactElement | null {
  const { viewport } = useKgxUi();
  const [mounted, setMounted] = React.useState(on);
  const [canvas, setCanvas] = React.useState<PixelCanvas | null>(null);
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const level = React.useRef(0);
  const pointer = React.useRef<EdgePointer | null>(null);
  const followed = React.useRef<((at: PointerAt) => void) | undefined>(undefined);
  const move = React.useCallback((at: PointerAt) => followed.current?.(at), []);
  if (on && !mounted) setMounted(true);

  const picture = React.useMemo(
    () =>
      mounted && size.width > 0 && size.height > 0
        ? edgePicture(size.width, size.height, { brightness, temperature, top })
        : null,
    [brightness, mounted, size.height, size.width, temperature, top],
  );
  const ready = React.useCallback((node: unknown) => {
    const drawable = typeof HTMLCanvasElement !== 'undefined' && node instanceof HTMLCanvasElement;
    setCanvas(drawable ? node : null);
  }, []);
  const measure = React.useCallback((next: { readonly width: number; readonly height: number }) => {
    setSize((old) => (old.width === next.width && old.height === next.height ? old : next));
  }, []);

  React.useEffect(() => {
    if (!canvas || !picture) return undefined;
    const out = new Uint8Array(picture.pixels.length);
    const goal = on ? 1 : 0;
    const step = viewport.reducedMotion ? 1 : 0;
    let frame = 0;
    let before = 0;
    const draw = (now: number): void => {
      frame = 0;
      const passed = before ? (now - before) / FADE_MS : 0;
      before = now;
      const moved = step || passed;
      level.current = on
        ? Math.min(goal, level.current + moved)
        : Math.max(goal, level.current - moved);
      partEdge(picture, size.width, pointer.current, level.current, out);
      show(canvas, picture.width, picture.height, out);
      if (level.current !== goal) ask();
      else if (!on) setMounted(false);
      else before = 0;
    };
    const ask = (): void => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const follow = (event: PointerAt): void => {
      pointer.current = { x: event.clientX, y: event.clientY };
      ask();
    };
    followed.current = follow;
    ask();
    const stop = (): void => {
      followed.current = undefined;
      cancelAnimationFrame(frame);
    };
    // Natively the box itself hears it, for it does not keep the pointer from what is below.
    if (typeof window === 'undefined') return stop;
    // The engine keeps the events of its canvas to itself, so they are heard on the way down.
    window.addEventListener('pointermove', follow, { passive: true, capture: true });
    return () => {
      stop();
      window.removeEventListener('pointermove', follow, { capture: true });
    };
  }, [canvas, on, picture, size.width, viewport.reducedMotion]);

  if (!mounted) return null;
  return (
    <Box
      ariaHidden
      dataKind="edge-light-overlay"
      {...(typeof window === 'undefined' ? { onPointerMoveEvent: move } : {})}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 7500, overflow: 'hidden' },
        pointerEvents: 'none',
      }}
    >
      <CanvasSurface
        contextKind="2d"
        ariaHidden
        onCanvasReady={ready}
        onLayout={measure}
        style={{
          layout: { display: 'block', width: pct(100), height: pct(100) },
          pointerEvents: 'none',
        }}
      />
    </Box>
  );
}
