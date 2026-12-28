/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../core/ports.js';
import { createValue } from '../../core/value.js';
import {
  classifyHandGestures,
  drawReactionOverlay,
  INITIAL_CENTER_STAGE,
  stepCenterStageSpring,
  targetCenterStageFrame,
  type CenterStageSpringState,
} from '../camfx-math.js';
import {
  DEFAULT_CAMERA_EFFECTS,
  DEFAULT_PRESENTER_OVERLAY,
  isCameraEffectsBypass,
  type CameraEffectConfig,
  type CameraFxState,
  type ReactionKind,
  type VirtualBackgroundSpec,
} from '../media-types.js';
import type { CameraFxPort, MediaPrivacyPort } from '../ports.js';
import { presentCanvas } from '../../programs/media/types.js';
import {
  coverCrop,
  drawPresenterLargeScene,
  drawSegmentedForeground,
  drawSimulatedStudioFeed,
  drawVirtualBackground,
} from './camfx-render.js';
import { createSharedOnnxMediaEngine, type SharedOnnxMediaEngine } from './onnx-runtime.js';

interface PersistedCamFx {
  readonly effectsByClient: Readonly<Record<string, CameraEffectConfig>>;
  readonly customBackgrounds: readonly VirtualBackgroundSpec[];
}

function readPersisted(store: StorePort | undefined): PersistedCamFx {
  if (!store) return { effectsByClient: {}, customBackgrounds: [] };
  try {
    const raw = store.load();
    if (!raw) return { effectsByClient: {}, customBackgrounds: [] };
    const parsed = JSON.parse(raw) as Partial<PersistedCamFx>;
    return {
      effectsByClient:
        parsed.effectsByClient && typeof parsed.effectsByClient === 'object'
          ? parsed.effectsByClient
          : {},
      customBackgrounds: Array.isArray(parsed.customBackgrounds) ? parsed.customBackgrounds : [],
    };
  } catch {
    return { effectsByClient: {}, customBackgrounds: [] };
  }
}

export interface BrowserCameraFxOptions {
  readonly store?: StorePort;
  readonly mediaPrivacy?: MediaPrivacyPort;
  readonly getCameraStream?: (client?: string) => MediaStream | null;
  readonly getScreenStream?: () => MediaStream | null;
  readonly onnx?: SharedOnnxMediaEngine;
}

export interface BrowserCameraFxHandle {
  readonly port: CameraFxPort;
  readonly dispose: () => void;
}

const REACTION_DURATION_MS = 3200;
const GESTURE_COOLDOWN_MS = 2500;
/** Thirty pictures a second, with room for a screen whose frames are a little early. */
const FRAME_MS = 1000 / 30 - 4;

/**
 * Browser Testbench `yuzu-camfx` controller with per-app effect persistence,
 * zero-copy bypass / zero-idle ONNX suspension, and live preview compositing.
 */
export function createBrowserCameraFxPort(
  options: BrowserCameraFxOptions = {},
): BrowserCameraFxHandle {
  const { store, mediaPrivacy, getCameraStream, getScreenStream } = options;
  const onnx = options.onnx ?? createSharedOnnxMediaEngine();
  const initial = readPersisted(store);

  const state = createValue<CameraFxState>({
    available: true,
    processing: false,
    onnxReady: false,
    activeDeviceName: 'Built-in Camera',
    effectsByClient: initial.effectsByClient,
    presenter: DEFAULT_PRESENTER_OVERLAY,
    reactions: [],
    customBackgrounds: initial.customBackgrounds,
  });

  let reactionSeq = 0;
  let lastGestureAt = 0;
  let spring: CenterStageSpringState = INITIAL_CENTER_STAGE;
  let cachedMask: Float32Array | null = null;
  let onnxInFlight = false;
  let lastOnnxAt = 0;
  let videoEl: HTMLVideoElement | null = null;
  let boundVideoStream: MediaStream | null = null;
  let screenVideoEl: HTMLVideoElement | null = null;
  let boundScreenStream: MediaStream | null = null;
  const customImageCache = new Map<string, HTMLImageElement>();

  const persist = (): void => {
    const cur = state.state();
    store?.save(
      JSON.stringify({
        effectsByClient: cur.effectsByClient,
        customBackgrounds: cur.customBackgrounds,
      }),
    );
  };

  const effectsFor = (client: string): CameraEffectConfig =>
    state.state().effectsByClient[client] ?? DEFAULT_CAMERA_EFFECTS;

  const computeProcessingState = (): void => {
    const active = mediaPrivacy?.state().active ?? [];
    const camSessions = active.filter((s) => s.kind === 'camera');
    const screenSessions = active.filter((s) => s.kind === 'screen');
    const presenter = state.state().presenter;

    const hasCamera = camSessions.length > 0;
    const presenterActive = screenSessions.length > 0 && presenter.mode !== 'off';

    if (!hasCamera && !presenterActive) {
      if (state.state().processing) {
        state.set((prev) => ({ ...prev, processing: false }));
        void onnx.suspend();
        cachedMask = null;
      }
      return;
    }

    const frontClient = camSessions[0]?.client ?? screenSessions[0]?.client ?? 'default';
    const fx = effectsFor(frontClient);
    const shouldProcess = !isCameraEffectsBypass(fx, presenterActive ? presenter.mode : 'off');

    if (!shouldProcess && state.state().processing) {
      void onnx.suspend();
      cachedMask = null;
    }

    const deviceName = camSessions[0]?.deviceName ?? state.state().activeDeviceName;
    if (
      state.state().processing !== shouldProcess ||
      state.state().activeDeviceName !== deviceName ||
      state.state().onnxReady !== onnx.isReady()
    ) {
      state.set((prev) => ({
        ...prev,
        processing: shouldProcess,
        activeDeviceName: deviceName,
        onnxReady: onnx.isReady(),
      }));
    }
  };

  const triggerReaction = (
    _client: string,
    kind: ReactionKind,
    triggeredBy: 'manual' | 'gesture' = 'manual',
  ): void => {
    reactionSeq += 1;
    const id = reactionSeq;
    const startedAt = Date.now();
    state.set((prev) => ({
      ...prev,
      reactions: [...prev.reactions, { id, kind, startedAt, triggeredBy }].slice(-6),
    }));
    setTimeout(() => {
      state.set((prev) => ({
        ...prev,
        reactions: prev.reactions.filter((r) => r.id !== id),
      }));
    }, REACTION_DURATION_MS + 100);
  };

  const ensureVideo = (stream: MediaStream | null): HTMLVideoElement | null => {
    if (!stream || typeof document === 'undefined') return null;
    if (!videoEl) {
      videoEl = document.createElement('video');
      videoEl.muted = true;
      videoEl.playsInline = true;
    }
    if (boundVideoStream !== stream) {
      boundVideoStream = stream;
      videoEl.srcObject = stream;
      void videoEl.play().catch(() => undefined);
    }
    return videoEl.readyState >= 2 ? videoEl : null;
  };

  const ensureScreenVideo = (stream: MediaStream | null): HTMLVideoElement | null => {
    if (!stream || typeof document === 'undefined') return null;
    if (!screenVideoEl) {
      screenVideoEl = document.createElement('video');
      screenVideoEl.muted = true;
      screenVideoEl.playsInline = true;
    }
    if (boundScreenStream !== stream) {
      boundScreenStream = stream;
      screenVideoEl.srcObject = stream;
      void screenVideoEl.play().catch(() => undefined);
    }
    return screenVideoEl.readyState >= 2 ? screenVideoEl : null;
  };

  const renderCameraFrame = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    client: string,
  ): void => {
    const fx = effectsFor(client);
    const now = Date.now();
    const video = ensureVideo(getCameraStream?.(client) ?? null);

    if (!video) {
      drawSimulatedStudioFeed(ctx, w, h, fx, now / 1000, customImageCache);
    } else if (isCameraEffectsBypass(fx, state.state().presenter.mode)) {
      const { sx, sy, sw, sh } = coverCrop(video.videoWidth, video.videoHeight, w, h);
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
    } else {
      if (!onnxInFlight && now - lastOnnxAt > 110) {
        lastOnnxAt = now;
        onnxInFlight = true;
        void (async () => {
          try {
            const needsSeg =
              fx.portrait ||
              fx.studioLight ||
              fx.background.kind !== 'none' ||
              state.state().presenter.mode === 'large';
            if (needsSeg) cachedMask = await onnx.segmentPerson(video);
            if (fx.centerStage) {
              const faces = await onnx.detectFaces(video);
              spring = stepCenterStageSpring(spring, targetCenterStageFrame(faces), 0.11);
            }
            if (fx.reactionsGestures && now - lastGestureAt > GESTURE_COOLDOWN_MS) {
              const gesture = classifyHandGestures(await onnx.detectHands(video));
              if (gesture) {
                lastGestureAt = now;
                triggerReaction(client, gesture, 'gesture');
              }
            }
          } finally {
            onnxInFlight = false;
          }
        })();
      }

      const cropZoom = fx.centerStage ? spring.zoom : fx.framing.zoom;
      const cropCx = fx.centerStage ? spring.cx : 0.5 + fx.framing.panX;
      const cropCy = fx.centerStage ? spring.cy : 0.5 + fx.framing.panY;
      const { sx, sy, sw, sh } = coverCrop(
        video.videoWidth,
        video.videoHeight,
        w,
        h,
        cropZoom,
        cropCx,
        cropCy,
      );

      if (fx.background.kind !== 'none') {
        drawVirtualBackground(ctx, w, h, fx.background, customImageCache);
      } else if (fx.portrait) {
        ctx.save();
        ctx.filter = `blur(${Math.round(3 + fx.portraitBlur * 14)}px)`;
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
      }

      if (fx.studioLight) {
        ctx.fillStyle = `rgba(10, 14, 24, ${0.18 + fx.studioLightIntensity * 0.3})`;
        ctx.fillRect(0, 0, w, h);
      }

      if (fx.portrait || fx.studioLight || fx.background.kind !== 'none') {
        drawSegmentedForeground(ctx, video, sx, sy, sw, sh, w, h, fx, cachedMask);
      }
    }

    for (const reaction of state.state().reactions) {
      const progress = (now - reaction.startedAt) / REACTION_DURATION_MS;
      if (progress >= 0 && progress <= 1) {
        drawReactionOverlay(ctx, w, h, reaction.kind, progress);
      }
    }
  };

  /** Draws a picture as often as a camera has a new one, for as long as somebody looks. */
  const drawLive = (
    canvas: HTMLCanvasElement,
    paint: (ctx: CanvasRenderingContext2D) => void,
  ): (() => void) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return () => undefined;
    let raf = 0;
    let drawnAt = -Infinity;
    const loop = (now: number): void => {
      raf = requestAnimationFrame(loop);
      if (now - drawnAt < FRAME_MS) return;
      drawnAt = now;
      paint(ctx);
      presentCanvas(canvas);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  };

  const attachPreview = (canvas: HTMLCanvasElement, client: string): (() => void) =>
    drawLive(canvas, (ctx) => renderCameraFrame(ctx, canvas.width, canvas.height, client));

  const attachPresenterPreview = (
    canvas: HTMLCanvasElement,
    variant: 'bubble' | 'mini',
  ): (() => void) =>
    drawLive(canvas, (ctx) => {
      const client =
        mediaPrivacy?.state().active.find((s) => s.kind === 'camera')?.client ?? 'presenter';
      const camera = (): void => renderCameraFrame(ctx, canvas.width, canvas.height, client);
      if (variant === 'bubble') {
        camera();
        return;
      }
      drawPresenterLargeScene(
        ctx,
        canvas.width,
        canvas.height,
        state.state().presenter,
        ensureScreenVideo(getScreenStream?.() ?? null),
        camera,
      );
    });

  const unsubMedia = mediaPrivacy?.subscribe(computeProcessingState);
  computeProcessingState();

  return {
    port: {
      state: state.state,
      subscribe: state.subscribe,
      effectsFor,
      updateEffects: (client, patch) => {
        const next: CameraEffectConfig = { ...effectsFor(client), ...patch };
        state.set((prev) => ({
          ...prev,
          effectsByClient: { ...prev.effectsByClient, [client]: next },
        }));
        persist();
        computeProcessingState();
      },
      triggerReaction: (client, kind) => triggerReaction(client, kind, 'manual'),
      addCustomBackground: (spec) => {
        state.set((prev) => ({
          ...prev,
          customBackgrounds: [...prev.customBackgrounds.filter((b) => b.id !== spec.id), spec],
        }));
        persist();
      },
      setPresenter: (patch) => {
        state.set((prev) => ({ ...prev, presenter: { ...prev.presenter, ...patch } }));
        computeProcessingState();
      },
      attachPreview,
      attachPresenterPreview,
    },
    dispose: () => {
      unsubMedia?.();
      void onnx.suspend();
    },
  };
}
