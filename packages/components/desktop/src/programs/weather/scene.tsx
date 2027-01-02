/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct } from '@kgx/ir';
import { Box, CanvasSurface, useKgxUi } from '@kgx/ui';
import { isRainyScene, isSnowyScene } from './codes.js';
import type { WeatherBoundsRegistry } from './live/bounds.js';
import { startFrames, useLively, usePaused } from './live/frames.js';
import { SkyWorkerClient } from './live/sky-client.js';
import { PrecipitationPhysics } from './particles.js';
import { SkyRenderer, skyGradientMaterial, skyPaletteOf } from './sky.js';
import type { WeatherSceneKind } from './types.js';

export {
  createBoundsRegistry,
  isCardSeen,
  removeCardBounds,
  setCardBounds,
  setViewportBounds,
  type WeatherBoundsRegistry,
} from './live/bounds.js';

interface SurfaceCanvas extends HTMLCanvasElement {
  present?: () => void;
  presentPixels?: (width: number, height: number, pixels: Uint8Array) => void;
  flush?: () => void;
}

function presentSurface(node: SurfaceCanvas): void {
  if (typeof node.present === 'function') node.present();
  else node.flush?.();
}

/**
 * Full-bleed living volumetric FBM sky backdrop.
 * Runs continuously without tearing down on scene changes so weather/city switches cross-fade
 * smoothly, while clouds loop seamlessly across tileable FBM fields.
 */
export const WeatherSkyBackdrop = React.memo(function WeatherSkyBackdrop({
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
  const lively = useLively();
  const paused = usePaused();
  const canvasRef = React.useRef<SurfaceCanvas | null>(null);
  const workerRef = React.useRef<SkyWorkerClient | null>(null);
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
  // Volumetric clouds are softly bilinear-upscaled on the GPU; capping synthesis at ~240px wide
  // preserves identical visual richness while cutting CPU pixel math by >2.5×.
  const pixelWidth = Math.max(
    112,
    Math.min(248, Math.round(size.width * 0.28), Math.round(Math.sqrt(44000 * aspect))),
  );
  const pixelHeight = Math.max(72, Math.round(pixelWidth / aspect));
  const material = React.useMemo(() => skyGradientMaterial(scene), [scene]);

  React.useEffect(() => {
    const client = new SkyWorkerClient();
    workerRef.current = client.available ? client : null;
    return () => {
      client.dispose();
      if (workerRef.current === client) workerRef.current = null;
    };
  }, []);

  React.useEffect(() => {
    let lastMs = 0;
    const startMs = Date.now();

    const presentBuffer = (w: number, h: number, pixels: Uint8ClampedArray): void => {
      const node = canvasRef.current;
      if (!node) return;
      if (typeof node.presentPixels === 'function') {
        node.presentPixels(
          w,
          h,
          new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
        );
        return;
      }
      const ctx = typeof node.getContext === 'function' ? node.getContext('2d') : null;
      if (!ctx || typeof ImageData === 'undefined') return;
      if (node.width !== w) node.width = w;
      if (node.height !== h) node.height = h;
      ctx.putImageData(
        new ImageData(
          new Uint8ClampedArray(pixels.buffer as ArrayBuffer, pixels.byteOffset, pixels.byteLength),
          w,
          h,
        ),
        0,
        0,
      );
      presentSurface(node);
    };

    const worker = workerRef.current;
    worker?.setFrameHandler(presentBuffer);

    const renderOnce = (nowMs: number): void => {
      const node = canvasRef.current;
      if (!node) return;
      const dt = lastMs === 0 ? 0.05 : Math.min(0.12, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      const elapsedSec = (nowMs - startMs) / 1000;
      const { scene: s, windSpeed: w, locationId: loc, reducedMotion } = liveProps.current;
      if (!reducedMotion) skyRef.current.step(dt, pixelWidth, pixelHeight, s, w, loc);

      if (
        worker?.available &&
        worker.request({
          width: pixelWidth,
          height: pixelHeight,
          dt,
          scene: s,
          elapsedSec,
          windSpeed: w,
          ...(loc === undefined ? {} : { locationId: loc }),
          reducedMotion,
        })
      ) {
        return;
      }

      const direct = typeof node.presentPixels === 'function';
      const ctx = direct
        ? null
        : typeof node.getContext === 'function'
          ? node.getContext('2d')
          : null;
      if (!direct) {
        if (!ctx) return;
        if (node.width !== pixelWidth) node.width = pixelWidth;
        if (node.height !== pixelHeight) node.height = pixelHeight;
      }
      skyRef.current.draw(
        ctx,
        pixelWidth,
        pixelHeight,
        s,
        reducedMotion ? 1.5 : elapsedSec,
        w,
        direct,
      );
      const buf = direct ? skyRef.current.lastImageBuffer : null;
      if (direct && buf) {
        node.presentPixels!(
          buf.width,
          buf.height,
          new Uint8Array(buf.data.buffer, buf.data.byteOffset, buf.data.byteLength),
        );
      } else {
        presentSurface(node);
      }
    };

    if (viewport.reducedMotion) {
      renderOnce(Date.now());
      return () => {
        worker?.setFrameHandler(null);
      };
    }

    const stopFrames = startFrames(
      (nowMs) => {
        if (!lively.current) {
          // Keep background sky gently drifting without burning CPU/GPU or busting backdrop cache.
          renderOnce(nowMs);
          return 2500;
        }
        renderOnce(nowMs);
        return skyRef.current.flashIntensity > 0.02 || skyRef.current.isTransitioning ? 55 : 125;
      },
      lively,
      paused,
    );
    return () => {
      stopFrames();
      worker?.setFrameHandler(null);
    };
  }, [pixelHeight, pixelWidth, readyTick, skyRef, lively, paused, viewport.reducedMotion]);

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
});

/**
 * Crisp native-resolution celestial & storm overlay (pinpoint twinkling stars, meteors,
 * and sharp fork lightning) rendered above the soft volumetric cloud layer and below the UI.
 */
export const WeatherSkyDetailOverlay = React.memo(function WeatherSkyDetailOverlay({
  scene,
  skyRef,
}: {
  readonly scene: WeatherSceneKind;
  readonly skyRef: React.RefObject<SkyRenderer>;
}): React.ReactElement | null {
  const { viewport } = useKgxUi();
  const lively = useLively();
  const paused = usePaused();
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

    if (viewport.reducedMotion) {
      paint(Date.now());
      return undefined;
    }

    return startFrames(
      (nowMs) => {
        if (!lively.current) return 500;
        paint(nowMs);
        return skyRef.current.flashIntensity > 0.02 ? 32 : 52;
      },
      lively,
      paused,
    );
  }, [
    mounted,
    pixelHeight,
    pixelWidth,
    readyTick,
    scale,
    size.height,
    size.width,
    skyRef,
    lively,
    paused,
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
});

/** Foreground precipitation overlay rendering softened rain/snow bouncing off glass card top rims. */
export const WeatherPrecipitationOverlay = React.memo(function WeatherPrecipitationOverlay({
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
  const lively = useLively();
  const paused = usePaused();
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

  const scale = size.width > 640 ? 640 / size.width : 1;
  const pixelWidth = Math.max(1, Math.round(size.width * scale));
  const pixelHeight = Math.max(1, Math.round(size.height * scale));

  React.useEffect(() => {
    if (!mounted) return undefined;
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

    if (viewport.reducedMotion) {
      renderOnce(Date.now());
      return undefined;
    }

    return startFrames(
      (nowMs) => {
        if (!lively.current) return 400;
        renderOnce(nowMs);
        return 32;
      },
      lively,
      paused,
    );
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
    lively,
    paused,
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
});
