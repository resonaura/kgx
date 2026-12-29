/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { presentCanvas } from '../programs/media/types.js';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  CanvasSurface,
  KgxIcon,
  Modal,
  Pressable,
  Row,
  Slider,
  Stack,
  Text,
  VideoSurface,
} from '@kgx/ui';
import type { CaptureController } from './controller.js';
import type { CaptureArtifact, CaptureRect } from './types.js';
import { useTranslation } from '../locale/i18n.js';

interface Stroke {
  readonly color: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

const MARKUP_COLORS = [
  { css: '#ff3b30', color: rgba(255, 59, 48, 1) },
  { css: '#ffcc00', color: rgba(255, 204, 0, 1) },
  { css: '#0a84ff', color: rgba(10, 132, 255, 1) },
  { css: '#34c759', color: rgba(52, 199, 89, 1) },
  { css: '#ffffff', color: rgba(255, 255, 255, 1) },
] as const;

function ImageMarkupEditor({
  artifact,
  onChange,
}: {
  readonly artifact: CaptureArtifact;
  readonly onChange: (next: CaptureArtifact) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [tool, setTool] = React.useState<'pen' | 'crop'>('pen');
  const [color, setColor] = React.useState<string>(MARKUP_COLORS[0].css);
  const [strokes, setStrokes] = React.useState<readonly Stroke[]>([]);
  const [cropRect, setCropRect] = React.useState<CaptureRect | null>(null);
  const [drawing, setDrawing] = React.useState<Stroke | null>(null);
  const [cropStart, setCropStart] = React.useState<{
    readonly x: number;
    readonly y: number;
  } | null>(null);
  const canvasRef = React.useRef<unknown>(null);
  const imgRef = React.useRef<HTMLImageElement | null>(null);

  const stageW = 580;
  const stageH = Math.max(
    240,
    Math.min(380, Math.round((stageW * artifact.height) / Math.max(1, artifact.width))),
  );

  const paint = React.useCallback((): void => {
    const node = canvasRef.current;
    if (!(node instanceof HTMLCanvasElement)) return;
    const ctx = node.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, stageW, stageH);
    if (imgRef.current) {
      ctx.drawImage(imgRef.current, 0, 0, stageW, stageH);
    }
    const all = drawing ? [...strokes, drawing] : strokes;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    for (const s of all) {
      if (s.points.length < 2) continue;
      ctx.strokeStyle = s.color;
      ctx.beginPath();
      ctx.moveTo(s.points[0]!.x, s.points[0]!.y);
      for (let i = 1; i < s.points.length; i += 1) {
        ctx.lineTo(s.points[i]!.x, s.points[i]!.y);
      }
      ctx.stroke();
    }
    if (cropRect && cropRect.width > 4 && cropRect.height > 4) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
      ctx.setLineDash([]);
    }
    presentCanvas(node);
  }, [strokes, drawing, cropRect, stageH]);

  React.useEffect(() => {
    if (typeof Image === 'undefined' || !artifact.dataUrl) return;
    const img = new window.Image();
    img.onload = () => {
      imgRef.current = img;
      paint();
    };
    img.src = artifact.dataUrl;
  }, [artifact.dataUrl, paint]);

  React.useEffect(() => {
    paint();
  }, [paint]);

  const exportAnnotated = (crop?: CaptureRect | null): void => {
    const node = canvasRef.current;
    if (!(node instanceof HTMLCanvasElement)) return;
    const sx = crop ? Math.max(0, Math.round(crop.x)) : 0;
    const sy = crop ? Math.max(0, Math.round(crop.y)) : 0;
    const sw = crop ? Math.max(8, Math.round(crop.width)) : stageW;
    const sh = crop ? Math.max(8, Math.round(crop.height)) : stageH;
    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(node, sx, sy, sw, sh, 0, 0, sw, sh);
    const dataUrl = out.toDataURL('image/png');
    out.toBlob((blob) => {
      if (!blob) return;
      void blob.arrayBuffer().then((buf) => {
        setStrokes([]);
        setCropRect(null);
        onChange({
          ...artifact,
          dataUrl,
          bytes: new Uint8Array(buf),
          width: sw,
          height: sh,
        });
      });
    }, 'image/png');
  };

  const toLocal = (ev: HostSurfacePointerEvent): { readonly x: number; readonly y: number } => ({
    x: Math.max(0, Math.min(stageW, ev.clientX - ev.rect.left)),
    y: Math.max(0, Math.min(stageH, ev.clientY - ev.rect.top)),
  });

  return (
    <Stack gapPx={10} align="center" style={{ layout: { width: pct(100) } }}>
      <Row justify="between" align="center" style={{ layout: { width: px(stageW) } }}>
        <Row gapPx={6} align="center">
          <Button
            size="sm"
            variant={tool === 'pen' ? 'primary' : 'secondary'}
            onClick={() => setTool('pen')}
          >
            {t('Markup')}
          </Button>
          <Button
            size="sm"
            variant={tool === 'crop' ? 'primary' : 'secondary'}
            onClick={() => setTool('crop')}
          >
            {t('Crop')}
          </Button>
          {tool === 'pen' && (
            <Row gapPx={4} align="center" style={{ layout: { margin: insets(0, 0, 0, 6) } }}>
              {MARKUP_COLORS.map((swatch) => (
                <Pressable
                  key={swatch.css}
                  ariaLabel={t('Text color: {name}', { name: swatch.css })}
                  onActivate={() => setColor(swatch.css)}
                  style={{
                    layout: { width: px(18), height: px(18) },
                    corners: corners(9, 'round'),
                    material: new SolidMaterial(swatch.color),
                    border: {
                      width: color === swatch.css ? 2 : 1,
                      style: 'solid',
                      color:
                        color === swatch.css
                          ? colorToken('textPrimary')
                          : colorToken('borderSubtle'),
                    },
                    cursor: 'pointer',
                  }}
                />
              ))}
            </Row>
          )}
        </Row>
        <Row gapPx={6} align="center">
          {strokes.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setStrokes((s) => s.slice(0, -1))}>
              {t('Undo')}
            </Button>
          )}
          {(strokes.length > 0 || (cropRect && cropRect.width > 8)) && (
            <Button size="sm" variant="primary" onClick={() => exportAnnotated(cropRect)}>
              {cropRect ? t('Apply Crop') : t('Apply Markup')}
            </Button>
          )}
        </Row>
      </Row>

      <Box
        style={{
          layout: { width: px(stageW), height: px(stageH), overflow: 'hidden' },
          corners: corners(10, 'round'),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          material: new SolidMaterial(rgba(12, 14, 18, 0.92)),
        }}
      >
        <CanvasSurface
          canvasRef={canvasRef}
          width={stageW}
          height={stageH}
          ariaLabel={t('Screenshot Markup Canvas')}
          onPointerDownEvent={(ev) => {
            if (ev.button !== 0) return;
            ev.setPointerCapture();
            const pt = toLocal(ev);
            if (tool === 'pen') setDrawing({ color, points: [pt] });
            else {
              setCropStart(pt);
              setCropRect({ x: pt.x, y: pt.y, width: 0, height: 0 });
            }
          }}
          onPointerMoveEvent={(ev) => {
            const pt = toLocal(ev);
            if (drawing) {
              setDrawing({ ...drawing, points: [...drawing.points, pt] });
            } else if (cropStart) {
              setCropRect({
                x: Math.min(cropStart.x, pt.x),
                y: Math.min(cropStart.y, pt.y),
                width: Math.abs(pt.x - cropStart.x),
                height: Math.abs(pt.y - cropStart.y),
              });
            }
          }}
          onPointerUpEvent={() => {
            if (drawing) {
              setStrokes((prev) => [...prev, drawing]);
              setDrawing(null);
            }
            setCropStart(null);
          }}
          style={{
            layout: { width: px(stageW), height: px(stageH) },
            cursor: 'pointer',
          }}
        />
      </Box>
    </Stack>
  );
}

function VideoTrimPreview({
  artifact,
  onChange,
}: {
  readonly artifact: CaptureArtifact;
  readonly onChange: (next: CaptureArtifact) => void;
}): React.ReactElement {
  const t = useTranslation();
  const totalSec = Math.max(1, Number(((artifact.durationMs ?? 5000) / 1000).toFixed(1)));
  const [trimStart, setTrimStart] = React.useState(artifact.trimStartSec ?? 0);
  const [trimEnd, setTrimEnd] = React.useState(artifact.trimEndSec ?? totalSec);

  return (
    <Stack gapPx={12} align="center" style={{ layout: { width: pct(100) } }}>
      <Box
        style={{
          layout: { width: px(580), height: px(326), overflow: 'hidden' },
          corners: corners(10, 'round'),
          material: new SolidMaterial(rgba(8, 10, 14, 0.95)),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        }}
      >
        <VideoSurface
          src={artifact.dataUrl}
          controls
          playsInline
          objectFit="contain"
          style={{ layout: { width: pct(100), height: pct(100) } }}
        />
      </Box>
      <Stack
        gapPx={8}
        style={{
          layout: { width: px(580), padding: insets(10, 12) },
          corners: corners(10, 'round'),
          material: new SolidMaterial(colorToken('surfaceSecondary', 0.6)),
        }}
      >
        <Row justify="between" align="center">
          <Text size={12.5} weight={600}>
            {t('Trim Clip')}
          </Text>
          <Text size={12} tone="secondary" style={{ typography: { tabularNums: true } }}>
            {trimStart.toFixed(1)}s – {trimEnd.toFixed(1)}s (
            {Math.max(0.1, trimEnd - trimStart).toFixed(1)}s)
          </Text>
        </Row>
        <Slider
          label={t('Start')}
          min={0}
          max={Math.max(0.5, trimEnd - 0.2)}
          step={0.1}
          value={trimStart}
          onChange={(v) => setTrimStart(v)}
        />
        <Slider
          label={t('End')}
          min={Math.min(totalSec, trimStart + 0.2)}
          max={totalSec}
          step={0.1}
          value={trimEnd}
          onChange={(v) => setTrimEnd(v)}
        />
        <Row justify="end">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              onChange({
                ...artifact,
                trimStartSec: trimStart,
                trimEndSec: trimEnd,
                durationMs: Math.round(Math.max(0.1, trimEnd - trimStart) * 1000),
              })
            }
          >
            {t('Apply Trim')}
          </Button>
        </Row>
      </Stack>
    </Stack>
  );
}

/** Quick Preview modal opened by clicking a Floating Thumbnail (Markup/Crop, Trim, Copy, Share, Delete, Done). */
export const CapturePreviewModal = React.memo(function CapturePreviewModal({
  controller,
}: {
  readonly controller: CaptureController;
}): React.ReactElement | null {
  const t = useTranslation();
  const state = React.useSyncExternalStore(
    controller.subscribe,
    controller.state,
    controller.state,
  );
  const item = state.previewId
    ? state.thumbnails.find((t) => t.artifact.id === state.previewId)
    : undefined;
  const [copiedNotice, setCopiedNotice] = React.useState(false);

  if (!item) return null;
  const { artifact } = item;

  const triggerDownloadShare = (): void => {
    if (typeof document === 'undefined' || !artifact.dataUrl) return;
    const link = document.createElement('a');
    link.href = artifact.dataUrl;
    link.download = artifact.filename;
    link.click();
  };

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) controller.closePreview(true);
      }}
      title={artifact.filename}
      size="lg"
      footer={
        <Row justify="between" align="center" style={{ layout: { width: pct(100) } }}>
          <Row gapPx={8} align="center">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void controller.copyArtifact(artifact.id).then((ok) => {
                  if (ok) {
                    setCopiedNotice(true);
                    setTimeout(() => setCopiedNotice(false), 1600);
                  }
                });
              }}
            >
              {copiedNotice ? t('Copied') : t('Copy')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<KgxIcon name="share" size={14} />}
              onClick={triggerDownloadShare}
            >
              {t('Share')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => void controller.deleteThumbnail(artifact.id)}
            >
              {t('Delete')}
            </Button>
          </Row>
          <Button size="sm" variant="primary" onClick={() => controller.closePreview(true)}>
            {t('Done')}
          </Button>
        </Row>
      }
    >
      {artifact.kind === 'image' ? (
        <ImageMarkupEditor
          artifact={artifact}
          onChange={(next) => controller.updateArtifact(artifact.id, next)}
        />
      ) : (
        <VideoTrimPreview
          artifact={artifact}
          onChange={(next) => controller.updateArtifact(artifact.id, next)}
        />
      )}
    </Modal>
  );
});
