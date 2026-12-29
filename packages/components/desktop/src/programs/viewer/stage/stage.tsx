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
import type { HostSurfaceWheelEvent } from '@kgx/host';
import { Fields } from './fields.js';
import { Box, Button, CanvasSurface, KgxIcon, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { asCanvasLike, pixelRatio, presentCanvas, sharpContext } from '../../media/types.js';
import { gradeImagePixels } from '../image-ops.js';
import { usePaper } from '../pdf/paper.js';
import { DEFAULT_PHOTO_EDIT } from '../presets.js';
import { erase, hasHoles } from '../select/mask.js';
import { LockedStage } from './locked.js';
import type { ViewerSession, ViewerState } from '../session.js';
import type { StageBrush } from './brush.js';
import { paintStageCanvas, stageNaturalSize } from './draw.js';
import { useFilm } from './film.js';
import { StageOverlays } from './overlays.js';
import { useStagePointer } from './pointer.js';
import { useTranslation } from '../../../locale/i18n.js';

/** Interactive stage for Images (grade/grain/crop/split-compare/markup), Videos (60fps + grade), and PDFs. */
export function ViewerStage({
  session,
  state,
  brush,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
  readonly brush?: StageBrush;
}): React.ReactElement {
  const t = useTranslation();
  const [stageSize, setStageSize] = React.useState({ width: 640, height: 480 });
  const canvasRef = React.useRef<unknown>(null);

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
  const gradedPhoto = React.useMemo(() => {
    if (state.kind !== 'image' || !state.bitmap) return null;
    const { pixels, width, height } = state.bitmap;
    const graded = gradeImagePixels(pixels, width, height, colorsOf);
    if (state.photoEdit.erased) erase(graded.pixels, width, height, state.photoEdit.erased);
    return graded;
  }, [state.kind, state.bitmap, colorsOf, state.photoEdit.erased]);

  const { bitmap } = state;
  /** The ground shows through somewhere, and a shadow of a box around it would lie. */
  const isClear = React.useMemo(
    () => state.photoEdit.erased !== null || (bitmap !== null && hasHoles(bitmap.pixels)),
    [bitmap, state.photoEdit.erased],
  );

  React.useEffect(() => {
    if (gradedPhoto) session.set({ histogram: gradedPhoto.histogram });
  }, [gradedPhoto, session]);

  const page = state.kind === 'pdf' ? state.pdf?.pages[state.pageIndex] : undefined;
  const paper = usePaper(page, scale * pixelRatio());

  const seek = useFilm(session, state, canvasRef, displayW, displayH);
  const pointer = useStagePointer(session, state, displayW, displayH, brush);
  const brushSize = brush?.size;
  const { draft, line } = pointer;

  const paintStatic = React.useCallback(
    (node: unknown) => {
      const canvas = asCanvasLike(node);
      if (!canvas || state.kind === 'video') return;
      const ctx = sharpContext(canvas, displayW, displayH);
      if (!ctx) return;
      paintStageCanvas(
        ctx,
        state,
        gradedPhoto,
        { draft, line, brush: brushSize },
        displayW,
        displayH,
        scale,
        paper,
      );
      presentCanvas(canvas);
    },
    [state, displayW, displayH, scale, gradedPhoto, draft, line, brushSize, paper],
  );

  React.useLayoutEffect(() => {
    paintStatic(canvasRef.current);
  }, [paintStatic]);

  const paperId = page?.id;
  React.useEffect(() => {
    if (paperId !== undefined) void session.readPage();
  }, [session, state.activeId, paperId]);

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

  if (state.loading) {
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
            <CanvasSurface
              canvasRef={canvasRef}
              onCanvasReady={paintStatic}
              width={displayW}
              height={displayH}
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
              onPointerDownEvent={pointer.down}
              onPointerMoveEvent={pointer.move}
              onPointerUpEvent={pointer.up}
              onPointerCancel={pointer.up}
              onWheelEvent={wheel}
            />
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
        onSeekVideo={seek}
      />
    </Box>
  );
}
