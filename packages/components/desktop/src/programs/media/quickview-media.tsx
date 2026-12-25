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
import {
  Box,
  Button,
  CanvasSurface,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  Slider,
  Stack,
  Text,
} from '@kgx/ui';
import { renderClipFrame, type CinemaClip } from './clips.js';
import { PdfPageThumb } from './thumbnails.js';
import { asCanvasLike, formatDuration, mimeOf, presentCanvas } from './types.js';
import { renderMarkupLayer } from '../viewer/markup.js';
import { renderPdfPageContent } from '../viewer/pdf/content.js';
import { effectivePageSize, type PdfDocumentModel } from '../viewer/pdf/types.js';

export function QuickVideoPlayer({
  clip,
  bytes,
  name,
}: {
  readonly clip: CinemaClip | null;
  readonly bytes: Uint8Array;
  readonly name: string;
}): React.ReactElement {
  const [playing, setPlaying] = React.useState(true);
  const [muted, setMuted] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [duration, setDuration] = React.useState(clip?.duration ?? 0);
  const canvasRef = React.useRef<unknown>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const stateRef = React.useRef({ playing, time });
  stateRef.current = { playing, time };

  const W = 560;
  const H = 315;

  React.useEffect(() => {
    if (clip || typeof document === 'undefined') {
      videoRef.current = null;
      return undefined;
    }
    const safe = new Uint8Array(bytes.byteLength);
    safe.set(bytes);
    const url = URL.createObjectURL(new Blob([safe], { type: mimeOf(name) }));
    const video = document.createElement('video');
    video.src = url;
    video.playsInline = true;
    video.loop = true;
    video.muted = muted;
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) setDuration(video.duration);
      void video.play().catch(() => undefined);
    };
    videoRef.current = video;
    return () => {
      video.pause();
      video.src = '';
      URL.revokeObjectURL(url);
      videoRef.current = null;
    };
  }, [clip, bytes, name]);

  React.useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    if (playing) void video.play().catch(() => undefined);
    else video.pause();
  }, [playing, muted]);

  React.useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let localTime = stateRef.current.time;
    let frames = 0;
    const tick = (now: number): void => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const canvas = asCanvasLike(canvasRef.current);
      if (canvas) {
        if (canvas.width !== W) canvas.width = W;
        if (canvas.height !== H) canvas.height = H;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          if (clip) {
            if (stateRef.current.playing) {
              localTime = (localTime + dt) % clip.duration;
              if (frames % 6 === 0) setTime(localTime);
            } else {
              localTime = stateRef.current.time;
            }
            renderClipFrame(ctx, clip, localTime, W, H);
          } else if (videoRef.current && videoRef.current.readyState >= 2) {
            ctx.drawImage(videoRef.current, 0, 0, W, H);
            if (frames % 6 === 0) setTime(videoRef.current.currentTime);
          }
          presentCanvas(canvas);
        }
      }
      frames += 1;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [clip]);

  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(W),
          height: px(H),
          maxWidth: pct(100),
          overflow: 'hidden',
        },
        corners: corners(10, 'round'),
        material: new SolidMaterial(rgba(10, 12, 18)),
        shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 32, color: rgba(0, 0, 0, 0.36) }],
      }}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        width={W}
        height={H}
        ariaLabel={name}
        style={{ layout: { width: pct(100), height: pct(100) } }}
      />
      <Row
        gapPx={8}
        align="center"
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(12), right: px(12), bottom: px(10) },
            padding: insets(6, 12),
          },
          corners: corners(14, 'round'),
          material: new SolidMaterial(rgba(14, 16, 24, 0.82)),
          border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
        }}
      >
        <Pressable
          ariaLabel={playing ? 'Pause' : 'Play'}
          onActivate={() => setPlaying((p) => !p)}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(26),
              height: px(26),
            },
            corners: corners(13, 'round'),
            material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
          }}
        >
          <KgxIcon name={playing ? 'pause' : 'play'} size={13} color={rgba(255, 255, 255)} />
        </Pressable>
        <Text size={10} mono style={{ typography: { color: rgba(255, 255, 255, 0.85) } }}>
          {formatDuration(time)}
        </Text>
        <Box style={{ layout: { flexGrow: 1, minWidth: px(60) } }}>
          <Slider
            aria-label="Scrub video"
            min={0}
            max={Math.max(0.1, duration)}
            step={0.05}
            value={Math.min(duration, time)}
            onChange={(t) => {
              setTime(t);
              if (videoRef.current) videoRef.current.currentTime = t;
            }}
          />
        </Box>
        <Text size={10} mono style={{ typography: { color: rgba(255, 255, 255, 0.6) } }}>
          {formatDuration(duration)}
        </Text>
        <Pressable
          ariaLabel={muted ? 'Unmute' : 'Mute'}
          onActivate={() => setMuted((m) => !m)}
          style={{ layout: { padding: insets(3) }, material: new SolidMaterial(transparentColor) }}
        >
          <KgxIcon name={muted ? 'volume-x' : 'volume-2'} size={14} color={rgba(255, 255, 255)} />
        </Pressable>
      </Row>
    </Box>
  );
}

export function QuickPdfCanvas({
  doc,
  pageIndex,
  onPageChange,
}: {
  readonly doc: PdfDocumentModel;
  readonly pageIndex: number;
  readonly onPageChange: (index: number) => void;
}): React.ReactElement {
  const page = doc.pages[pageIndex] ?? doc.pages[0];
  const canvasRef = React.useRef<unknown>(null);
  const dim = page ? effectivePageSize(page) : { width: 612, height: 792 };
  const scale = Math.min(370 / dim.width, 330 / dim.height);
  const w = Math.max(80, Math.round(dim.width * scale));
  const h = Math.max(80, Math.round(dim.height * scale));

  const paint = React.useCallback(
    (node: unknown) => {
      const canvas = asCanvasLike(node);
      if (!canvas || !page) return;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderPdfPageContent(ctx, page, scale);
      renderMarkupLayer(ctx, page.markup, w, h);
      presentCanvas(canvas);
    },
    [page, scale, w, h],
  );

  React.useLayoutEffect(() => {
    paint(canvasRef.current);
  }, [paint]);

  return (
    <Row
      gapPx={12}
      align="center"
      justify="center"
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <Stack align="center" gapPx={8}>
        <Box
          style={{
            layout: { width: px(w), height: px(h), overflow: 'hidden' },
            corners: corners(5, 'round'),
            material: new SolidMaterial(rgba(255, 255, 255)),
            shadows: [{ offsetX: 0, offsetY: 10, blurRadius: 28, color: rgba(0, 0, 0, 0.28) }],
          }}
        >
          <CanvasSurface
            canvasRef={canvasRef}
            onCanvasReady={paint}
            width={w}
            height={h}
            ariaLabel={`PDF page ${pageIndex + 1}`}
            style={{ layout: { width: px(w), height: px(h) } }}
          />
        </Box>
        {doc.pages.length > 1 && (
          <Row gapPx={8} align="center">
            <Button
              size="sm"
              variant="secondary"
              disabled={pageIndex <= 0}
              onClick={() => onPageChange(pageIndex - 1)}
            >
              Prev
            </Button>
            <Text size={11} mono tone="secondary">
              Page {pageIndex + 1} / {doc.pages.length}
            </Text>
            <Button
              size="sm"
              variant="secondary"
              disabled={pageIndex >= doc.pages.length - 1}
              onClick={() => onPageChange(pageIndex + 1)}
            >
              Next
            </Button>
          </Row>
        )}
      </Stack>
      {doc.pages.length > 1 && (
        <ScrollView
          style={{ layout: { width: px(78), height: px(320), flexShrink: 0 } }}
          shadowSizePx={0}
        >
          <Stack gapPx={8} align="center" style={{ layout: { padding: insets(4) } }}>
            {doc.pages.map((p, idx) => (
              <Pressable
                key={p.id}
                ariaLabel={`Jump to page ${idx + 1}`}
                onActivate={() => onPageChange(idx)}
                style={{
                  layout: { padding: insets(3) },
                  corners: corners(6, 'round'),
                  border: {
                    width: idx === pageIndex ? 2 : 0,
                    style: 'solid',
                    color: idx === pageIndex ? colorToken('accent') : transparentColor,
                  },
                  material: new SolidMaterial(transparentColor),
                }}
              >
                <PdfPageThumb page={p} width={58} />
              </Pressable>
            ))}
          </Stack>
        </ScrollView>
      )}
    </Row>
  );
}
