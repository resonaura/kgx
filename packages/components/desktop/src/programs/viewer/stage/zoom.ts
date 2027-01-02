/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePinchEvent, KgxScrollHandle } from '@kgx/host';
import type { ViewerSession } from '../session.js';

type Size = { readonly width: number; readonly height: number };

/** Keep ordinary pictures on one texture across wheel, pinch, fit and actual-size changes. */
export function rasterSize(natural: Size, scale: number, ratio: number, photo: boolean) {
  const edge = Math.max(natural.width, natural.height, 1);
  // Cap unzoomed photo raster at 2048px to avoid multi-megabyte uploads while staying crisp.
  const limit = photo ? (scale > 1.35 ? 2560 : 2048) : 3072;
  const factor = photo ? Math.min(1, limit / edge) / ratio : Math.min(scale, limit / (edge * ratio));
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
  const focusRef = React.useRef<{ u: number; v: number; x: number; y: number } | null>(null);
  const targetRef = React.useRef<number | null>(null);
  const currentRef = React.useRef<number | null>(null);
  const frameRef = React.useRef<number | null>(null);
  const lastAtRef = React.useRef<number>(0);
  const fitRef = React.useRef(fit);
  fitRef.current = fit;

  React.useLayoutEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      targetRef.current = null;
      currentRef.current = null;
      focusRef.current = null;
    },
    [key],
  );

  const stepAnimation = React.useCallback(
    (now: number): void => {
      frameRef.current = null;
      const target = targetRef.current;
      if (target === null) return;
      const curFit = fitRef.current;
      const current = currentRef.current ?? (session.state().zoom || curFit);
      const dt = lastAtRef.current > 0 ? Math.min(0.05, Math.max(0.004, (now - lastAtRef.current) / 1000)) : 0.016;
      lastAtRef.current = now;
      // Exponential critically-damped tracking (~22 rad/s) gives silky smooth macOS-style zoom.
      const alpha = 1 - Math.exp(-dt * 22);
      const next = current + (target - current) * alpha;
      const done = Math.abs(target - next) <= Math.max(0.001, target * 0.0025);
      const applied = done ? target : next;
      currentRef.current = applied;
      session.set({
        zoom: Math.abs(applied - curFit) < curFit * 0.002 ? 0 : applied,
      });
      if (done) {
        targetRef.current = null;
        currentRef.current = null;
        lastAtRef.current = 0;
      } else {
        frameRef.current = requestAnimationFrame(stepAnimation);
      }
    },
    [session],
  );

  const zoom = (rawDelta: number, left: number, top: number): void => {
    const delta = Math.max(-0.24, Math.min(0.24, rawDelta));
    const curFit = fitRef.current;
    const minZoom = Math.min(curFit, 0.05);
    const base = targetRef.current ?? (session.state().zoom || curFit);
    const next = Math.max(minZoom, Math.min(8, base * Math.exp(delta)));
    if (Math.abs(base - next) < 1e-5) return;
    const x = Math.max(0, Math.min(stage.width, left));
    const y = Math.max(0, Math.min(stage.height, top));
    const box = geometry(display, stage, bottom);
    focusRef.current = {
      u: ((scroll.current?.scrollLeft ?? 0) + x - box.x) / Math.max(1, display.width),
      v: ((scroll.current?.scrollTop ?? 0) + y - box.y) / Math.max(1, display.height),
      x,
      y,
    };
    if (currentRef.current === null) currentRef.current = session.state().zoom || curFit;
    targetRef.current = next;
    if (frameRef.current === null) {
      lastAtRef.current = performance.now();
      frameRef.current = requestAnimationFrame(stepAnimation);
    }
  };

  const pinch = (event: HostSurfacePinchEvent): void => {
    event.preventDefault();
    event.stopPropagation?.();
    if (event.phase === 'move') {
      // Calibrated trackpad pinch gain so zooming feels controlled and smooth rather than jumpy.
      zoom(event.delta * 0.72, event.clientX - event.rect.left, event.clientY - event.rect.top);
    }
  };

  React.useLayoutEffect(() => {
    const focus = focusRef.current;
    if (!focus) return;
    const box = geometry(display, stage, bottom);
    scroll.current?.scrollTo({
      left: Math.max(0, Math.min(box.maxX, box.x + focus.u * display.width - focus.x)),
      top: Math.max(0, Math.min(box.maxY, box.y + focus.v * display.height - focus.y)),
      behavior: 'instant',
    });
    if (targetRef.current === null) focusRef.current = null;
  }, [display.width, display.height, stage.width, stage.height, scroll, bottom]);

  return { zoom, pinch };
}
