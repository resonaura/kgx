/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import type { HostSurfacePointerEvent, HostSurfaceWheelEvent } from '@kgx/host';
import { Box, CanvasSurface, KgxIcon, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { renderClipFrame } from '../media/clips.js';
import { asCanvasLike, mimeOf, pixelRatio, presentCanvas, sharpContext } from '../media/types.js';
import { grabCrop, pullCrop, type CropGrab } from './crop.js';
import { gradeImagePixels } from './image-ops.js';
import { hitTestMarkup, moveMarkupItem } from './markup.js';
import { usePaper } from './pdf/paper.js';
import { nextMarkupId, type ViewerSession, type ViewerState } from './session.js';
import {
  createMarkupDraft,
  extendMarkupDraft,
  paintStageCanvas,
  stageNaturalSize,
} from './stage-draw.js';
import { StageOverlays } from './stage-overlays.js';
import type { CropRect, MarkupItem, MarkupPoint } from './types.js';
import { useTranslation } from '../../locale/i18n.js';

interface DragGesture {
  readonly mode: 'draw' | 'move' | 'compare' | 'crop';
  readonly start: MarkupPoint;
  readonly draft?: MarkupItem;
  readonly movingId?: string;
  readonly originalItem?: MarkupItem;
  readonly crop?: { readonly from: CropRect; readonly grab: CropGrab };
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function normPoint(event: HostSurfacePointerEvent): MarkupPoint {
  return {
    x: clamp01((event.clientX - event.rect.left) / Math.max(1, event.rect.width)),
    y: clamp01((event.clientY - event.rect.top) / Math.max(1, event.rect.height)),
  };
}

/** Interactive stage for Images (grade/grain/crop/split-compare/markup), Videos (60fps + grade), and PDFs. */
export function ViewerStage({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const t = useTranslation();
  const [stageSize, setStageSize] = React.useState({ width: 640, height: 480 });
  const canvasRef = React.useRef<unknown>(null);
  const gesture = React.useRef<DragGesture | null>(null);
  const [liveDraft, setLiveDraft] = React.useState<MarkupItem | null>(null);
  const videoElRef = React.useRef<HTMLVideoElement | null>(null);

  React.useEffect(() => {
    if (
      state.kind !== 'video' ||
      state.clip ||
      !state.videoBytes ||
      typeof document === 'undefined'
    ) {
      videoElRef.current = null;
      return undefined;
    }
    const safe = new Uint8Array(state.videoBytes.byteLength);
    safe.set(state.videoBytes);
    const url = URL.createObjectURL(new Blob([safe], { type: mimeOf(state.name) }));
    const video = document.createElement('video');
    video.src = url;
    video.playsInline = true;
    video.loop = state.loop;
    video.muted = state.muted;
    video.volume = state.volume;
    video.playbackRate = state.rate;
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) session.set({ duration: video.duration });
      if (state.playing) void video.play().catch(() => undefined);
    };
    videoElRef.current = video;
    return () => {
      video.pause();
      video.src = '';
      URL.revokeObjectURL(url);
      videoElRef.current = null;
    };
  }, [state.kind, state.clip, state.videoBytes, state.name, session]);

  React.useEffect(() => {
    const video = videoElRef.current;
    if (!video) return;
    video.muted = state.muted;
    video.volume = state.volume;
    video.loop = state.loop;
    video.playbackRate = state.rate;
    if (state.playing) void video.play().catch(() => undefined);
    else video.pause();
  }, [state.playing, state.muted, state.volume, state.loop, state.rate]);

  const natural = stageNaturalSize(state);

  const padY = state.kind === 'video' ? 104 : state.kind === 'pdf' ? 84 : 48;
  const fitScale = Math.min(
    Math.max(180, stageSize.width - 48) / Math.max(1, natural.width),
    Math.max(140, stageSize.height - padY) / Math.max(1, natural.height),
    1.5,
  );
  const scale = state.zoom === 0 ? fitScale : state.zoom;
  const displayW = Math.max(80, Math.round(natural.width * scale));
  const displayH = Math.max(60, Math.round(natural.height * scale));

  const gradedPhoto = React.useMemo(() => {
    if (state.kind !== 'image' || !state.bitmap) return null;
    return gradeImagePixels(
      state.bitmap.pixels,
      state.bitmap.width,
      state.bitmap.height,
      state.photoEdit,
    );
  }, [state.kind, state.bitmap, state.photoEdit]);

  React.useEffect(() => {
    if (gradedPhoto) session.set({ histogram: gradedPhoto.histogram });
  }, [gradedPhoto, session]);

  const page = state.kind === 'pdf' ? state.pdf?.pages[state.pageIndex] : undefined;
  const paper = usePaper(page, scale * pixelRatio());

  const paintStatic = React.useCallback(
    (node: unknown) => {
      const canvas = asCanvasLike(node);
      if (!canvas || state.kind === 'video') return;
      const ctx = sharpContext(canvas, displayW, displayH);
      if (!ctx) return;
      paintStageCanvas(ctx, state, gradedPhoto, liveDraft, displayW, displayH, scale, paper);
      presentCanvas(canvas);
    },
    [state, displayW, displayH, scale, gradedPhoto, liveDraft, paper],
  );

  React.useLayoutEffect(() => {
    paintStatic(canvasRef.current);
  }, [paintStatic]);

  const videoStateRef = React.useRef(state);
  videoStateRef.current = state;
  React.useEffect(() => {
    if (state.kind !== 'video') return undefined;
    let raf = 0;
    let lastTs = performance.now();
    let frameCounter = 0;
    let localTime = videoStateRef.current.time;
    const step = (now: number): void => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      const cur = videoStateRef.current;
      const canvas = asCanvasLike(canvasRef.current);
      if (canvas) {
        if (canvas.width !== displayW) canvas.width = displayW;
        if (canvas.height !== displayH) canvas.height = displayH;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          if (cur.clip) {
            if (cur.playing) {
              localTime += dt * cur.rate;
              if (localTime >= cur.clip.duration) {
                if (cur.loop) localTime %= cur.clip.duration;
                else {
                  localTime = cur.clip.duration;
                  session.set({ playing: false, time: localTime });
                }
              }
              if (frameCounter % 6 === 0) session.set({ time: localTime });
            } else {
              localTime = cur.time;
            }
            renderClipFrame(ctx, cur.clip, localTime, displayW, displayH);
          } else if (videoElRef.current && videoElRef.current.readyState >= 2) {
            ctx.drawImage(videoElRef.current, 0, 0, displayW, displayH);
            if (frameCounter % 6 === 0) session.set({ time: videoElRef.current.currentTime });
          }
          if (
            cur.photoEdit.preset !== 'original' ||
            cur.photoEdit.grain.amount > 0 ||
            Object.values(cur.photoEdit.adjustments).some((v) => Math.abs(v) > 0.5)
          ) {
            const frameData = ctx.getImageData(0, 0, displayW, displayH);
            const graded = gradeImagePixels(
              frameData.data,
              displayW,
              displayH,
              cur.photoEdit,
              cur.playing ? frameCounter : 0,
            );
            frameData.data.set(graded.pixels);
            ctx.putImageData(frameData, 0, 0);
          }
          presentCanvas(canvas);
        }
      }
      frameCounter += 1;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [state.kind, displayW, displayH, session]);

  const turning = React.useRef({ sum: 0, at: 0 });
  /** Zooms with Command or a pinch. A page that fits turns; what does not fit scrolls. */
  const wheel = (event: HostSurfaceWheelEvent): void => {
    const { deltaX, deltaY, deltaMode } = event;
    const by = deltaMode === 0 ? deltaY : deltaY * 16;
    if (event.zooms) {
      event.preventDefault();
      event.stopPropagation?.();
      session.set({ zoom: Math.max(0.1, Math.min(8, scale * Math.exp(-by * 0.006))) });
      return;
    }
    if (state.kind !== 'pdf' || displayH > stageSize.height) return;
    if (Math.abs(deltaX) > Math.abs(deltaY)) return;
    const now = performance.now();
    const { current } = turning;
    if (now - current.at < 260) return;
    current.sum = Math.sign(by) === Math.sign(current.sum) ? current.sum + by : by;
    if (Math.abs(current.sum) < 60) return;
    session.goPage(state.pageIndex + Math.sign(by));
    turning.current = { sum: 0, at: now };
  };

  const handlePointerDown = (event: HostSurfacePointerEvent): void => {
    const pt = normPoint(event);
    event.setPointerCapture();
    if (state.comparing && state.kind === 'image') {
      gesture.current = { mode: 'compare', start: pt };
      session.set({ splitPos: pt.x });
      return;
    }
    if (state.cropping && state.kind === 'image') {
      const from = state.cropDraft;
      const reach = { x: 14 / displayW, y: 14 / displayH };
      gesture.current = {
        mode: 'crop',
        start: pt,
        crop: { from, grab: grabCrop(from, pt, reach) },
      };
      return;
    }
    if (!state.markupOpen || (state.kind !== 'image' && state.kind !== 'pdf')) return;
    const { tool } = state.markupStyle;
    if (tool === 'select') {
      const hit = hitTestMarkup(session.activeMarkup(), pt.x, pt.y);
      session.set({ selectedMarkupId: hit?.id ?? null });
      if (hit) gesture.current = { mode: 'move', start: pt, movingId: hit.id, originalItem: hit };
      return;
    }
    if (tool === 'text' || tool === 'note') {
      session.set({ textPrompt: { kind: tool, x: pt.x, y: pt.y, value: '' } });
      return;
    }
    if (tool === 'signature') {
      const sig =
        state.signatures.find((s) => s.id === state.activeSignatureId) ?? state.signatures[0];
      if (sig) {
        session.addMarkup({
          id: nextMarkupId('sig'),
          kind: 'signature',
          x: Math.max(0.02, Math.min(0.72, pt.x - 0.13)),
          y: Math.max(0.02, Math.min(0.86, pt.y - 0.05)),
          width: 0.26,
          height: 0.1,
          strokes: sig.strokes,
          color: '#141720',
          strokeWidth: 2.2,
          opacity: 1,
        });
      }
      return;
    }
    const draft = createMarkupDraft(state, pt);
    if (draft) {
      gesture.current = { mode: 'draw', start: pt, draft };
      setLiveDraft(draft);
    }
  };

  const handlePointerMove = (event: HostSurfacePointerEvent): void => {
    const g = gesture.current;
    if (!g) return;
    const pt = normPoint(event);
    if (g.mode === 'compare') return session.set({ splitPos: pt.x });
    if (g.mode === 'crop' && g.crop)
      return session.set({ cropDraft: pullCrop(g.crop.from, g.crop.grab, g.start, pt) });
    if (g.mode === 'move' && g.movingId && g.originalItem) {
      return session.replaceMarkup(
        g.movingId,
        moveMarkupItem(g.originalItem, pt.x - g.start.x, pt.y - g.start.y),
      );
    }
    if (g.mode === 'draw' && g.draft) {
      const next = extendMarkupDraft(g.draft, g.start, pt);
      gesture.current = { ...g, draft: next };
      setLiveDraft(next);
    }
  };

  const handlePointerUp = (): void => {
    const g = gesture.current;
    gesture.current = null;
    if (g?.mode === 'draw' && g.draft) session.addMarkup(g.draft);
    if (g?.mode === 'move') session.settle();
    setLiveDraft(null);
  };

  if (state.loading) {
    return (
      <Row justify="center" align="center" style={{ layout: { flexGrow: 1 } }}>
        <Text tone="secondary" size={13}>
          {t('Loading {name}…', { name: state.name })}
        </Text>
      </Row>
    );
  }
  if (state.error) {
    return (
      <Stack justify="center" align="center" gapPx={8} style={{ layout: { flexGrow: 1 } }}>
        <KgxIcon name="warning" size={28} color={colorToken('critical')} />
        <Text size={13} weight={600}>
          {t('Could not open {name}', { name: state.name })}
        </Text>
        <Text size={12} tone="secondary">
          {state.error}
        </Text>
      </Stack>
    );
  }
  if (state.kind === 'text' && state.textContent !== null) {
    return (
      <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
        <Row justify="center" style={{ layout: { padding: insets(28) } }}>
          <Box
            style={{
              layout: { width: px(Math.min(640, stageSize.width - 48)), padding: insets(28, 32) },
              corners: corners(10, 'round'),
              material: new SolidMaterial(colorToken('surfaceElevated')),
              border: { width: 1, style: 'solid', color: colorToken('separator') },
              shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 24, color: rgba(0, 0, 0, 0.14) }],
            }}
          >
            <Text size={13} mono style={{ typography: { lineHeight: 1.6 } }}>
              {state.textContent}
            </Text>
          </Box>
        </Row>
      </ScrollView>
    );
  }

  return (
    <Box
      onLayout={setStageSize}
      style={{
        layout: {
          position: 'relative',
          flexGrow: 1,
          minWidth: px(0),
          minHeight: px(0),
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
        material: new SolidMaterial(colorToken('textPrimary', 0.055)),
      }}
    >
      <ScrollView scrollPolicy="both" style={{ layout: { width: pct(100), height: pct(100) } }}>
        <Row
          justify="center"
          align="center"
          style={{
            layout: {
              minWidth: pct(100),
              minHeight: pct(100),
              padding: insets(24, 24, state.kind === 'video' ? 88 : 64, 24),
            },
          }}
        >
          <Box
            key={`${state.activeId ?? 'empty'}-${state.pageIndex}`}
            motion={{
              initial: { opacity: 0.35, scale: 0.97 },
              animate: { opacity: 1, scale: 1 },
              durationMs: 180,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              layout: {
                position: 'relative',
                width: px(displayW),
                height: px(displayH),
                overflow: 'hidden',
                flexShrink: 0,
              },
              corners: corners(state.kind === 'pdf' ? 4 : 8, 'round'),
              material: new SolidMaterial(
                state.kind === 'pdf' ? rgba(255, 255, 255) : rgba(12, 14, 20),
              ),
              shadows: [{ offsetX: 0, offsetY: 14, blurRadius: 36, color: rgba(0, 0, 0, 0.32) }],
            }}
          >
            <CanvasSurface
              canvasRef={canvasRef}
              onCanvasReady={paintStatic}
              width={displayW}
              height={displayH}
              ariaLabel={state.name}
              style={{
                layout: { width: px(displayW), height: px(displayH) },
                material: new SolidMaterial(transparentColor),
                cursor: state.comparing ? 'ew-resize' : 'default',
              }}
              onPointerDownEvent={handlePointerDown}
              onPointerMoveEvent={handlePointerMove}
              onPointerUpEvent={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheelEvent={wheel}
            />
            {state.comparing && state.kind === 'image' && (
              <>
                <Box
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: px(10), top: px(10) },
                      padding: insets(3, 8),
                    },
                    corners: corners(99, 'round'),
                    material: new SolidMaterial(rgba(10, 12, 18, 0.72)),
                    pointerEvents: 'none',
                  }}
                >
                  <Text
                    size={10}
                    weight={600}
                    style={{ typography: { color: rgba(255, 255, 255) } }}
                  >
                    {t('Original')}
                  </Text>
                </Box>
                <Box
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { right: px(10), top: px(10) },
                      padding: insets(3, 8),
                    },
                    corners: corners(99, 'round'),
                    material: new SolidMaterial(rgba(10, 12, 18, 0.72)),
                    pointerEvents: 'none',
                  }}
                >
                  <Text
                    size={10}
                    weight={600}
                    style={{ typography: { color: rgba(255, 255, 255) } }}
                  >
                    {t('Edited')}
                  </Text>
                </Box>
              </>
            )}
          </Box>
        </Row>
      </ScrollView>

      <StageOverlays
        session={session}
        state={state}
        stageWidth={stageSize.width}
        onSeekVideo={(t) => {
          session.set({ time: t });
          if (videoElRef.current) videoElRef.current.currentTime = t;
        }}
      />
    </Box>
  );
}
