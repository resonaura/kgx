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
import type { HostSurfacePointerEvent, HostSurfaceWheelEvent, KgxScrollHandle } from '@kgx/host';
import { Fields } from './fields.js';
import { Box, Button, CanvasSurface, KgxIcon, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { asCanvasLike, pixelRatio, presentCanvas, sharpContext } from '../../media/types.js';
import { gradeImagePixels } from '../image-ops.js';
import { usePaper } from '../pdf/paper.js';
import { DEFAULT_PHOTO_EDIT, isGraded } from '../presets.js';
import { erase, hasHoles } from '../select/mask.js';
import { LockedStage } from './locked.js';
import type { ViewerSession, ViewerState } from '../session.js';
import type { StageBrush } from './brush.js';
import { EMPTY_HISTOGRAM, paintStageCanvas, sampleHistogram, stageNaturalSize } from './draw.js';
import { usePan, panTo } from './pan.js';
import { rasterSize, useZoom } from './zoom.js';
import { useFilm } from './film.js';
import { StageOverlays } from './overlays.js';
import { useStagePointer } from './pointer.js';
import { useTranslation } from '../../../locale/i18n.js';

/** Interactive stage for Images (grade/grain/crop/split-compare/markup), videos, and PDFs. */
export function ViewerStage({
  session,
  state,
  brush,
  preview,
}: {
  readonly preview?: {
    readonly content: React.ReactNode;
    readonly width?: number;
    readonly height?: number;
  };
  readonly session: ViewerSession;
  readonly state: ViewerState;
  readonly brush?: StageBrush;
}): React.ReactElement {
  const t = useTranslation();
  const [stageSize, setStageSize] = React.useState({ width: 640, height: 480 });
  const canvasRef = React.useRef<unknown>(null);
  const scrollRef = React.useRef<KgxScrollHandle | null>(null);
  const stageOriginRef = React.useRef({ left: 0, top: 0 });
  const showingPreview = state.loading && preview !== undefined && state.kind === 'image';
  const natural =
    showingPreview && preview.width && preview.height
      ? { width: preview.width, height: preview.height }
      : stageNaturalSize(state);
  // Preserve visual on-screen zoom seamlessly when full-res replaces a preview with different dimensions.
  const prevNaturalRef = React.useRef<{ readonly id: string | null; readonly width: number }>({
    id: state.activeId,
    width: natural.width,
  });
  React.useLayoutEffect(() => {
    const prev = prevNaturalRef.current;
    prevNaturalRef.current = { id: state.activeId, width: natural.width };
    if (
      prev.id === state.activeId &&
      prev.width > 0 &&
      natural.width > 0 &&
      Math.abs(prev.width - natural.width) > 1 &&
      state.zoom > 0
    ) {
      session.set({ zoom: (state.zoom * prev.width) / natural.width });
    }
  }, [state.activeId, natural.width, state.zoom, session]);
  const padBottom = state.kind === 'video' ? 88 : state.kind === 'pdf' ? 64 : 24;
  const padY = 24 + padBottom;
  const fitScale = Math.min(
    Math.max(180, stageSize.width - 48) / Math.max(1, natural.width),
    Math.max(140, stageSize.height - padY) / Math.max(1, natural.height),
    1.5,
  );
  const scale = state.zoom === 0 ? fitScale : state.zoom;
  const displayW = Math.max(1, Math.round(natural.width * scale));
  const displayH = Math.max(1, Math.round(natural.height * scale));
  const fixed =
    state.kind === 'image' &&
    !brush &&
    !state.comparing &&
    !state.cropping &&
    !state.markupOpen &&
    !state.pick &&
    !state.marking &&
    !state.photoEdit.markup.length;
  // A movie frame is already decoded at its own pixel size. Zoom the surface, not the buffer.
  const movie = state.kind === 'video';
  const {
    width: canvasW,
    height: canvasH,
    factor,
  } = rasterSize(natural, scale, movie ? 1 : pixelRatio(), fixed || movie);
  const painted = React.useRef<{
    node: unknown;
    bitmap: ViewerState['bitmap'];
    edit: ViewerState['photoEdit'];
    original: boolean;
    width: number;
    height: number;
  } | null>(null);
  // A mark that is moved, or a frame that is pulled, does not change the colours.
  const { preset, presetIntensity, adjustments, grain, levels, curves, selective, retouch } =
    state.photoEdit;
  const colorsOf = React.useMemo(
    () => ({
      ...DEFAULT_PHOTO_EDIT,
      preset,
      presetIntensity,
      adjustments,
      grain,
      levels,
      curves,
      selective,
      retouch,
    }),
    [preset, presetIntensity, adjustments, grain, levels, curves, selective, retouch],
  );
  const needsGrading = isGraded(colorsOf) || state.photoEdit.erased !== null;
  const gradedPhoto = React.useMemo(() => {
    if (state.kind !== 'image' || !state.bitmap) return null;
    const { pixels, width, height } = state.bitmap;
    // Fast zero-copy path for unedited images: avoid 1.2M-pixel JS color grading on open.
    if (!needsGrading) return { pixels, histogram: EMPTY_HISTOGRAM };
    const graded = gradeImagePixels(pixels, width, height, colorsOf);
    if (state.photoEdit.erased) erase(graded.pixels, width, height, state.photoEdit.erased);
    return graded;
  }, [state.kind, state.bitmap, colorsOf, state.photoEdit.erased, needsGrading]);

  const { bitmap } = state;
  /** The ground shows through somewhere, and a shadow of a box around it would lie. */
  const isClear = React.useMemo(() => {
    if (state.photoEdit.erased !== null) return true;
    if (!bitmap) return false;
    // Opaque raster formats cannot have alpha transparency; skip scanning millions of pixels.
    if (/\.(jpe?g|heic|heif|bmp)$/i.test(state.name)) return false;
    return hasHoles(bitmap.pixels);
  }, [bitmap, state.photoEdit.erased, state.name]);

  React.useEffect(() => {
    if (!gradedPhoto) return undefined;
    if (needsGrading) {
      session.set({ histogram: gradedPhoto.histogram });
      return undefined;
    }
    if (!state.inspector || !state.bitmap) return undefined;
    // Compute a fast strided RGB histogram lazily only when the Inspector panel is actually open.
    const { pixels } = state.bitmap;
    const timer = setTimeout(() => session.set({ histogram: sampleHistogram(pixels) }), 24);
    return () => clearTimeout(timer);
  }, [gradedPhoto, needsGrading, state.inspector, state.bitmap, session]);

  const page = state.kind === 'pdf' ? state.pdf?.pages[state.pageIndex] : undefined;
  const paper = usePaper(page, scale * pixelRatio());

  const seek = useFilm(session, state, canvasRef, canvasW, canvasH);
  const pointer = useStagePointer(session, state, displayW, displayH, brush);
  const brushSize = brush?.size;
  const { draft, line } = pointer;

  const paintStatic = React.useCallback(
    (node: unknown) => {
      const canvas = asCanvasLike(node);
      if (!canvas || state.kind === 'video') return;
      const prev = painted.current;
      if (
        fixed &&
        prev !== null &&
        prev.node === node &&
        prev.bitmap === state.bitmap &&
        prev.edit === state.photoEdit &&
        prev.original === state.original &&
        prev.width === canvasW &&
        prev.height === canvasH
      )
        return;
      const ctx = sharpContext(canvas, canvasW, canvasH);
      if (!ctx) return;
      paintStageCanvas(
        ctx,
        state,
        gradedPhoto,
        { draft, line, brush: brushSize },
        canvasW,
        canvasH,
        factor,
        paper,
      );
      presentCanvas(canvas);
      painted.current = fixed
        ? {
            node,
            bitmap: state.bitmap,
            edit: state.photoEdit,
            original: state.original,
            width: canvasW,
            height: canvasH,
          }
        : null;
    },
    [state, canvasW, canvasH, fixed, factor, gradedPhoto, draft, line, brushSize, paper],
  );

  React.useLayoutEffect(() => {
    paintStatic(canvasRef.current);
  }, [paintStatic]);

  const paperId = page?.id;
  React.useEffect(() => {
    if (paperId !== undefined) void session.readPage();
  }, [session, state.activeId, paperId]);

  const turning = React.useRef({ sum: 0, at: 0 });
  const { zoom, pinch } = useZoom(
    session,
    scrollRef,
    stageSize,
    { width: displayW, height: displayH },
    fitScale,
    padBottom,
    state.activeId,
  );
  /** Zooms with Command/Ctrl+wheel anchored at cursor; turns pages or triggers swipe when fitted. */
  const canPan =
    state.kind === 'image' &&
    !state.cropping &&
    !state.comparing &&
    !state.markupOpen &&
    !state.marking &&
    !brush &&
    (displayW + 48 > stageSize.width || displayH + padY > stageSize.height);
  const pan = usePan(scrollRef, state.activeId, canPan);
  const wheel = (event: HostSurfaceWheelEvent): void => {
    const { deltaX, deltaY, deltaMode } = event;
    const by = deltaMode === 0 ? deltaY : deltaY * 16;
    if (event.zooms) {
      event.preventDefault();
      event.stopPropagation?.();
      const vx = Math.max(
        0,
        Math.min(stageSize.width, event.clientX - stageOriginRef.current.left),
      );
      const vy = Math.max(
        0,
        Math.min(stageSize.height, event.clientY - stageOriginRef.current.top),
      );
      zoom(-by * 0.0026, vx, vy);
      return;
    }
    if (canPan && scrollRef.current) {
      event.preventDefault();
      event.stopPropagation?.();
      const node = scrollRef.current;
      panTo(node, node.scrollLeft + deltaX * (deltaMode === 0 ? 1 : 16), node.scrollTop + by);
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

  if (state.loading && !showingPreview) {
    return (
      <Row justify="center" align="center" style={{ layout: { flexGrow: 1 } }}>
        <Text tone="secondary" size={13}>
          {t('Loading {name}…', { name: state.name })}
        </Text>
      </Row>
    );
  }
  if (state.activeId === null)
    return (
      <Stack justify="center" align="center" gapPx={14} style={{ layout: { flexGrow: 1 } }}>
        <KgxIcon name="image" size={36} color={colorToken('textSecondary')} />
        <Text size={13} tone="secondary">
          {t('Nothing is open')}
        </Text>
        <Button onClick={() => void session.importLocalFiles()}>{t('Open From Computer…')}</Button>
      </Stack>
    );
  if (state.locked) return <LockedStage session={session} wrong={state.locked.wrong} />;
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
            <Text
              size={13}
              mono
              style={{ typography: { lineHeight: 1.6, whiteSpace: 'pre-wrap' } }}
            >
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
      onPointerMoveEvent={(event: HostSurfacePointerEvent) => {
        stageOriginRef.current = { left: event.rect.left, top: event.rect.top };
      }}
      onPinchEvent={pinch}
      onWheelEvent={wheel}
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
        material: new SolidMaterial(
          state.kind === 'video' ? rgba(10, 11, 15) : colorToken('textPrimary', 0.055),
        ),
      }}
    >
      <ScrollView
        scrollRef={scrollRef}
        scrollPolicy="both"
        style={{ layout: { width: pct(100), height: pct(100) } }}
      >
        <Row
          justify="center"
          align="center"
          style={{
            layout: {
              width: px(Math.max(stageSize.width, displayW + 48)),
              height: px(Math.max(stageSize.height, displayH + padY)),
              flexShrink: 0,
              padding: insets(24, 24, padBottom, 24),
            },
          }}
        >
          <Box
            key={`${state.activeId ?? 'empty'}-${state.pageIndex}`}
            {...(showingPreview ? pan : {})}
            onPinchEvent={pinch}
            onWheelEvent={wheel}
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
                state.kind === 'pdf'
                  ? rgba(255, 255, 255)
                  : isClear
                    ? transparentColor
                    : rgba(12, 14, 20),
              ),
              shadows: isClear
                ? []
                : [{ offsetX: 0, offsetY: 14, blurRadius: 36, color: rgba(0, 0, 0, 0.32) }],
            }}
          >
            {showingPreview ? (
              preview.content
            ) : (
              <CanvasSurface
                canvasRef={canvasRef}
                onCanvasReady={paintStatic}
                width={canvasW}
                height={canvasH}
                ariaLabel={state.name}
                style={{
                  layout: { width: px(displayW), height: px(displayH) },
                  material: new SolidMaterial(transparentColor),
                  cursor: brush
                    ? 'pointer'
                    : state.comparing
                      ? 'ew-resize'
                      : state.pdf && !state.markupOpen && state.letters?.spans.length
                        ? 'text'
                        : 'default',
                }}
                {...(canPan
                  ? pan
                  : {
                      onPointerDownEvent: pointer.down,
                      onPointerMoveEvent: pointer.move,
                      onPointerUpEvent: pointer.up,
                      onPointerCancel: pointer.up,
                    })}
                onWheelEvent={wheel}
              />
            )}
            {page && !state.markupOpen && !state.marking && (
              <Fields
                key={page.id}
                session={session}
                page={page}
                width={displayW}
                height={displayH}
                scale={scale}
              />
            )}
            {state.comparing && state.kind === 'image' && (
              <>
                {(['Original', 'Edited'] as const).map((label) => (
                  <Box
                    key={label}
                    style={{
                      layout: {
                        position: 'absolute',
                        inset: label === 'Original' ? { left: px(10), top: px(10) } : { right: px(10), top: px(10) },
                        padding: insets(3, 8),
                      },
                      corners: corners(99, 'round'),
                      material: new SolidMaterial(rgba(10, 12, 18, 0.72)),
                      pointerEvents: 'none',
                    }}
                  >
                    <Text size={10} weight={600} style={{ typography: { color: rgba(255, 255, 255) } }}>
                      {t(label)}
                    </Text>
                  </Box>
                ))}
              </>
            )}
          </Box>
        </Row>
      </ScrollView>

      <StageOverlays
        session={session}
        state={state}
        stageWidth={stageSize.width}
        onSeekVideo={seek}
      />
    </Box>
  );
}
