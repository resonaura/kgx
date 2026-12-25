/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct } from '@kgx/ir';
import type { HostBounds } from '@kgx/host';
import { Box, CanvasSurface, useKgxUi } from '@kgx/ui';
import { isRainyScene, isSnowyScene } from './codes.js';
import { PrecipitationPhysics } from './particles.js';
import { SkyRenderer, skyGradientMaterial, skyPaletteOf } from './sky.js';
import type { CardCollisionRect, WeatherSceneKind } from './types.js';

interface SurfaceCanvas extends HTMLCanvasElement {
  present?: () => void;
  flush?: () => void;
}

interface RawCardEntry {
  readonly id: string;
  screenX: number;
  screenY: number;
  readonly scrollAtMeasure: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

export interface WeatherBoundsRegistry {
  readonly viewport: { x: number; y: number; width: number; height: number };
  viewportReady: boolean;
  scrollTop: number;
  readonly rawCards: Map<string, RawCardEntry>;
  readonly cards: Map<string, CardCollisionRect>;
}

export function createBoundsRegistry(): WeatherBoundsRegistry {
  return {
    viewport: { x: 0, y: 0, width: 960, height: 640 },
    viewportReady: false,
    scrollTop: 0,
    rawCards: new Map(),
    cards: new Map(),
  };
}

function projectRawCard(reg: WeatherBoundsRegistry, raw: RawCardEntry): CardCollisionRect {
  return {
    id: raw.id,
    x: raw.screenX - reg.viewport.x,
    contentY: raw.screenY - reg.viewport.y + raw.scrollAtMeasure,
    width: raw.width,
    height: raw.height,
    radius: raw.radius,
  };
}

/**
 * Updates the Weather viewport bounds and immediately re-projects all already-registered
 * cards so raindrop impacts align accurately on frame 1 even when child cards mount before parent.
 */
export function setViewportBounds(reg: WeatherBoundsRegistry, bounds: HostBounds): void {
  reg.viewport.x = bounds.x;
  reg.viewport.y = bounds.y;
  reg.viewport.width = bounds.width;
  reg.viewport.height = bounds.height;
  reg.viewportReady = true;

  for (const raw of reg.rawCards.values()) {
    reg.cards.set(raw.id, projectRawCard(reg, raw));
  }
}

export function setCardBounds(
  reg: WeatherBoundsRegistry,
  id: string,
  bounds: HostBounds,
  radius: number,
): void {
  if (bounds.width <= 0 || bounds.height <= 0) return;
  const raw: RawCardEntry = {
    id,
    screenX: bounds.x,
    screenY: bounds.y,
    scrollAtMeasure: reg.scrollTop,
    width: bounds.width,
    height: bounds.height,
    radius,
  };
  reg.rawCards.set(id, raw);
  if (reg.viewportReady) {
    reg.cards.set(id, projectRawCard(reg, raw));
  }
}

export function removeCardBounds(reg: WeatherBoundsRegistry, id: string): void {
  reg.rawCards.delete(id);
  reg.cards.delete(id);
}

function presentSurface(node: SurfaceCanvas): void {
  if (typeof node.present === 'function') node.present();
  else node.flush?.();
}

function scheduleFrame(cb: (nowMs: number) => void): () => void {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    const id = globalThis.requestAnimationFrame(cb);
    return () => globalThis.cancelAnimationFrame?.(id);
  }
  const timer = setTimeout(() => cb(Date.now()), 50);
  return () => clearTimeout(timer);
}

/**
 * Full-bleed living volumetric FBM sky backdrop.
 * Runs continuously without tearing down on scene changes so weather/city switches cross-fade
 * smoothly, while clouds loop seamlessly across tileable FBM fields.
 */
export function WeatherSkyBackdrop({
  scene,
  windSpeed,
  locationId,
  skyRef,
}: {
  readonly scene: WeatherSceneKind;
  readonly windSpeed: number;
  readonly locationId?: string;
  readonly skyRef: React.RefObject<SkyRenderer>;
}): React.ReactElement {
  const { viewport } = useKgxUi();
  const canvasRef = React.useRef<SurfaceCanvas | null>(null);
  const [readyTick, setReadyTick] = React.useState(0);
  const [size, setSize] = React.useState({ width: 960, height: 640 });
  const liveProps = React.useRef({
    scene,
    windSpeed,
    locationId,
    reducedMotion: viewport.reducedMotion,
  });
  liveProps.current = { scene, windSpeed, locationId, reducedMotion: viewport.reducedMotion };

  const aspect = Math.max(0.4, Math.min(3, size.width / Math.max(1, size.height)));
  const pixelWidth = Math.max(120, Math.min(264, Math.round(size.width * 0.28)));
  const pixelHeight = Math.max(80, Math.round(pixelWidth / aspect));
  const material = React.useMemo(() => skyGradientMaterial(scene), [scene]);

  React.useEffect(() => {
    let cancelled = false;
    let stopFrame: (() => void) | null = null;
    let lastMs = 0;
    const startMs = Date.now();

    const renderOnce = (nowMs: number): void => {
      const node = canvasRef.current;
      if (!node || typeof node.getContext !== 'function') return;
      if (node.width !== pixelWidth) node.width = pixelWidth;
      if (node.height !== pixelHeight) node.height = pixelHeight;
      const ctx = node.getContext('2d');
      if (!ctx) return;

      const dt = lastMs === 0 ? 0.05 : Math.min(0.12, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const elapsedSec = (nowMs - startMs) / 1000;
      const { scene: s, windSpeed: w, locationId: loc, reducedMotion } = liveProps.current;

      if (!reducedMotion) skyRef.current.step(dt, pixelWidth, pixelHeight, s, w, loc);
      skyRef.current.draw(ctx, pixelWidth, pixelHeight, s, reducedMotion ? 1.5 : elapsedSec, w);
      presentSurface(node);
    };

    renderOnce(Date.now());
    if (viewport.reducedMotion) return undefined;

    let lastDraw = 0;
    const loop = (nowMs: number): void => {
      if (cancelled) return;
      const fast = skyRef.current.flashIntensity > 0.02 || skyRef.current.isTransitioning;
      const interval = fast ? 34 : 72;
      if (nowMs - lastDraw >= interval) {
        lastDraw = nowMs;
        renderOnce(nowMs);
      }
      if (!cancelled) stopFrame = scheduleFrame(loop);
    };
    stopFrame = scheduleFrame(loop);
    return () => {
      cancelled = true;
      stopFrame?.();
    };
  }, [pixelHeight, pixelWidth, readyTick, skyRef, viewport.reducedMotion]);

  return (
    <Box
      ariaHidden
      backdropSource
      dataKind="weather-sky"
      onLayout={(measured) => {
        const w = Math.max(1, Math.round(measured.width));
        const h = Math.max(1, Math.round(measured.height));
        setSize((prev) =>
          Math.abs(prev.width - w) < 8 && Math.abs(prev.height - h) < 8
            ? prev
            : { width: w, height: h },
        );
      }}
      style={{
        layout: { position: 'absolute', inset: insets(0), overflow: 'hidden', zIndex: 0 },
        material,
        pointerEvents: 'none',
      }}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        onCanvasReady={() => setReadyTick((n) => n + 1)}
        contextKind="2d"
        width={pixelWidth}
        height={pixelHeight}
        ariaHidden
        style={{ layout: { width: pct(100), height: pct(100) }, pointerEvents: 'none' }}
      />
    </Box>
  );
}

/**
 * Crisp native-resolution celestial & storm overlay (pinpoint twinkling stars, meteors,
 * and sharp fork lightning) rendered above the soft volumetric cloud layer and below the UI.
 */
export function WeatherSkyDetailOverlay({
  scene,
  skyRef,
}: {
  readonly scene: WeatherSceneKind;
  readonly skyRef: React.RefObject<SkyRenderer>;
}): React.ReactElement | null {
  const { viewport } = useKgxUi();
  const wantsCrisp = skyPaletteOf(scene).starOpacity > 0.01 || scene === 'thunderstorm';
  const [mounted, setMounted] = React.useState(wantsCrisp);
  const canvasRef = React.useRef<SurfaceCanvas | null>(null);
  const [readyTick, setReadyTick] = React.useState(0);
  const [size, setSize] = React.useState({ width: 960, height: 640 });
  const liveWants = React.useRef(wantsCrisp);
  liveWants.current = wantsCrisp;

  React.useEffect(() => {
    if (wantsCrisp) setMounted(true);
    else if (viewport.reducedMotion || !canvasRef.current?.getContext?.('2d')) setMounted(false);
  }, [wantsCrisp, viewport.reducedMotion]);

  // Crisp 1× resolution (up to 1024px wide) so pinpoint stars are never stretched or soapy.
  const scale = size.width > 1024 ? 1024 / size.width : 1;
  const pixelWidth = Math.max(1, Math.round(size.width * scale));
  const pixelHeight = Math.max(1, Math.round(size.height * scale));

  React.useEffect(() => {
    if (!mounted) return undefined;
    let cancelled = false;
    let stopFrame: (() => void) | null = null;
    const startMs = Date.now();

    const paint = (nowMs: number): void => {
      const node = canvasRef.current;
      if (!node || typeof node.getContext !== 'function') return;
      if (node.width !== pixelWidth) node.width = pixelWidth;
      if (node.height !== pixelHeight) node.height = pixelHeight;
      const ctx = node.getContext('2d');
      if (!ctx) return;

      const elapsedSec = (nowMs - startMs) / 1000;
      ctx.save();
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      skyRef.current.drawCrispOverlay(
        ctx,
        size.width,
        size.height,
        viewport.reducedMotion ? 1.5 : elapsedSec,
      );
      ctx.restore();
      presentSurface(node);

      if (!liveWants.current && !skyRef.current.needsCrispOverlay) {
        setMounted(false);
      }
    };

    paint(Date.now());
    if (viewport.reducedMotion) return undefined;

    let lastDraw = 0;
    const loop = (nowMs: number): void => {
      if (cancelled) return;
      const interval = skyRef.current.flashIntensity > 0.02 ? 32 : 52;
      if (nowMs - lastDraw >= interval) {
        lastDraw = nowMs;
        paint(nowMs);
      }
      if (!cancelled) stopFrame = scheduleFrame(loop);
    };
    stopFrame = scheduleFrame(loop);
    return () => {
      cancelled = true;
      stopFrame?.();
    };
  }, [
    mounted,
    pixelHeight,
    pixelWidth,
    readyTick,
    scale,
    size.height,
    size.width,
    skyRef,
    viewport.reducedMotion,
  ]);

  if (!mounted) return null;
  return (
    <Box
      ariaHidden
      dataKind="weather-sky-detail"
      onLayout={(measured) => {
        const w = Math.max(1, Math.round(measured.width));
        const h = Math.max(1, Math.round(measured.height));
        setSize((prev) =>
          Math.abs(prev.width - w) < 6 && Math.abs(prev.height - h) < 6
            ? prev
            : { width: w, height: h },
        );
      }}
      style={{
        layout: { position: 'absolute', inset: insets(0), overflow: 'hidden', zIndex: 1 },
        pointerEvents: 'none',
      }}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        onCanvasReady={() => setReadyTick((n) => n + 1)}
        contextKind="2d"
        width={pixelWidth}
        height={pixelHeight}
        ariaHidden
        style={{ layout: { width: pct(100), height: pct(100) }, pointerEvents: 'none' }}
      />
    </Box>
  );
}

/** Foreground precipitation overlay rendering softened rain/snow bouncing off glass card top rims. */
export function WeatherPrecipitationOverlay({
  scene,
  windSpeed,
  registry,
  skyRef,
}: {
  readonly scene: WeatherSceneKind;
  readonly windSpeed: number;
  readonly registry: React.RefObject<WeatherBoundsRegistry>;
  readonly skyRef: React.RefObject<SkyRenderer>;
}): React.ReactElement | null {
  const { viewport } = useKgxUi();
  const active = isRainyScene(scene) || isSnowyScene(scene);
  const [mounted, setMounted] = React.useState(active);
  const canvasRef = React.useRef<SurfaceCanvas | null>(null);
  const [readyTick, setReadyTick] = React.useState(0);
  const physicsRef = React.useRef<PrecipitationPhysics | null>(null);
  if (!physicsRef.current) physicsRef.current = new PrecipitationPhysics();
  const [size, setSize] = React.useState({ width: 960, height: 640 });
  const liveProps = React.useRef({
    scene,
    windSpeed,
    active,
    reducedMotion: viewport.reducedMotion,
  });
  liveProps.current = { scene, windSpeed, active, reducedMotion: viewport.reducedMotion };

  React.useEffect(() => {
    if (active) setMounted(true);
    else if (viewport.reducedMotion || !canvasRef.current?.getContext?.('2d')) setMounted(false);
  }, [active, viewport.reducedMotion]);

  const scale = size.width > 768 ? 768 / size.width : 1;
  const pixelWidth = Math.max(1, Math.round(size.width * scale));
  const pixelHeight = Math.max(1, Math.round(size.height * scale));

  React.useEffect(() => {
    if (!mounted) return undefined;
    let cancelled = false;
    let stopFrame: (() => void) | null = null;
    let lastMs = 0;
    const startMs = Date.now();
    const physics = physicsRef.current!;

    const renderOnce = (nowMs: number): void => {
      const node = canvasRef.current;
      if (!node || typeof node.getContext !== 'function') return;
      if (node.width !== pixelWidth) node.width = pixelWidth;
      if (node.height !== pixelHeight) node.height = pixelHeight;
      const ctx = node.getContext('2d');
      if (!ctx) return;

      const dt = lastMs === 0 ? 0.032 : Math.min(0.06, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const elapsedSec = (nowMs - startMs) / 1000;
      const { scene: s, windSpeed: w, active: isWet } = liveProps.current;
      const reg = registry.current;
      const cards = Array.from(reg.cards.values());

      physics.step(dt, size.width, size.height, s, w, cards, reg.scrollTop, elapsedSec);
      ctx.save();
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      physics.draw(
        ctx,
        size.width,
        size.height,
        s,
        cards,
        reg.scrollTop,
        skyRef.current.flashIntensity,
      );
      ctx.restore();
      presentSurface(node);

      if (!isWet && !physics.hasVisibleParticles) {
        setMounted(false);
      }
    };

    renderOnce(Date.now());
    if (viewport.reducedMotion) return undefined;

    let lastDraw = 0;
    const loop = (nowMs: number): void => {
      if (cancelled) return;
      if (nowMs - lastDraw >= 32) {
        lastDraw = nowMs;
        renderOnce(nowMs);
      }
      if (!cancelled) stopFrame = scheduleFrame(loop);
    };
    stopFrame = scheduleFrame(loop);
    return () => {
      cancelled = true;
      stopFrame?.();
    };
  }, [
    mounted,
    pixelHeight,
    pixelWidth,
    readyTick,
    registry,
    scale,
    size.height,
    size.width,
    skyRef,
    viewport.reducedMotion,
  ]);

  if (!mounted) return null;
  return (
    <Box
      ariaHidden
      dataKind="weather-precipitation"
      onLayout={(measured) => {
        const w = Math.max(1, Math.round(measured.width));
        const h = Math.max(1, Math.round(measured.height));
        setSize((prev) =>
          Math.abs(prev.width - w) < 6 && Math.abs(prev.height - h) < 6
            ? prev
            : { width: w, height: h },
        );
      }}
      style={{
        layout: { position: 'absolute', inset: insets(0), overflow: 'hidden', zIndex: 20 },
        pointerEvents: 'none',
      }}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        onCanvasReady={() => setReadyTick((n) => n + 1)}
        contextKind="2d"
        width={pixelWidth}
        height={pixelHeight}
        ariaHidden
        style={{ layout: { width: pct(100), height: pct(100) }, pointerEvents: 'none' }}
      />
    </Box>
  );
}
