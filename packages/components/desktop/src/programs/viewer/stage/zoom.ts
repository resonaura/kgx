/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePinchEvent, KgxScrollHandle } from '@kgx/host';
import type { ViewerSession } from '../session.js';

type Size = { readonly width: number; readonly height: number };

/** Keep ordinary pictures on one texture across wheel, pinch, fit and actual-size changes. */
export function rasterSize(natural: Size, scale: number, ratio: number, photo: boolean) {
  const edge = Math.max(natural.width, natural.height, 1);
  const factor = photo ? Math.min(1, 2560 / edge) / ratio : Math.min(scale, 3072 / (edge * ratio));
  return {
    width: Math.max(1, Math.round(natural.width * factor)),
    height: Math.max(1, Math.round(natural.height * factor)),
    factor,
  };
}

function geometry(size: Size, stage: Size, bottom: number) {
  const w = Math.max(stage.width, size.width + 48);
  const h = Math.max(stage.height, size.height + 24 + bottom);
  return {
    x: (w - size.width) / 2,
    y: (h - size.height + 24 - bottom) / 2,
    maxX: w - stage.width,
    maxY: h - stage.height,
  };
}

export function useZoom(
  session: ViewerSession,
  scroll: React.RefObject<KgxScrollHandle | null>,
  stage: Size,
  display: Size,
  fit: number,
  bottom: number,
  key: string | null,
) {
  const pending = React.useRef<{ u: number; v: number; x: number; y: number } | null>(null);
  const queued = React.useRef<number | null>(null);
  const frame = React.useRef<number | null>(null);
  React.useLayoutEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = queued.current = pending.current = null;
    },
    [key],
  );
  const zoom = (delta: number, left: number, top: number): void => {
    const base = queued.current ?? (session.state().zoom || fit);
    const next = Math.max(Math.min(fit, 0.05), Math.min(8, base * Math.exp(delta)));
    if (base === next) return;
    const x = Math.max(0, Math.min(stage.width, left));
    const y = Math.max(0, Math.min(stage.height, top));
    const box = geometry(display, stage, bottom);
    pending.current = {
      u: ((scroll.current?.scrollLeft ?? 0) + x - box.x) / display.width,
      v: ((scroll.current?.scrollTop ?? 0) + y - box.y) / display.height,
      x,
      y,
    };
    queued.current = next;
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const value = queued.current;
      queued.current = null;
      if (value !== null) session.set({ zoom: Math.abs(value - fit) < fit * 0.001 ? 0 : value });
    });
  };
  const pinch = (event: HostSurfacePinchEvent): void => {
    event.preventDefault();
    event.stopPropagation?.();
    if (event.phase === 'move')
      zoom(event.delta, event.clientX - event.rect.left, event.clientY - event.rect.top);
  };
  React.useLayoutEffect(() => {
    const focus = pending.current;
    if (!focus || frame.current !== null) return;
    pending.current = null;
    const box = geometry(display, stage, bottom);
    scroll.current?.scrollTo({
      left: Math.max(0, Math.min(box.maxX, box.x + focus.u * display.width - focus.x)),
      top: Math.max(0, Math.min(box.maxY, box.y + focus.v * display.height - focus.y)),
      behavior: 'instant',
    });
  }, [display.width, display.height, stage.width, stage.height, scroll, bottom]);
  return { zoom, pinch };
}
