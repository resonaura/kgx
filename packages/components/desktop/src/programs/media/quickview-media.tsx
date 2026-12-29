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
import { effectivePageSize, type PdfDocumentModel } from '../viewer/pdf/types.js';
import { useTranslation } from '../../locale/i18n.js';

export function QuickVideoPlayer({
  clip,
  bytes,
  name,
  room,
}: {
  readonly clip: CinemaClip | null;
  readonly bytes: Uint8Array;
  readonly name: string;
  readonly room: { readonly width: number; readonly height: number };
}): React.ReactElement {
  const t = useTranslation();
  const [playing, setPlaying] = React.useState(true);
  const [muted, setMuted] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [duration, setDuration] = React.useState(clip?.duration ?? 0);
  const canvasRef = React.useRef<unknown>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const stateRef = React.useRef({ playing, time });
  stateRef.current = { playing, time };

  const shape = (clip?.width ?? 16) / (clip?.height ?? 9);
  const W = Math.round(Math.min(room.width, room.height * shape));
  const H = Math.round(W / shape);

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
  }, [clip, W, H]);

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
          ariaLabel={playing ? t('Pause') : t('Play')}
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
            aria-label={t('Scrub video')}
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
          ariaLabel={muted ? t('Unmute') : t('Mute')}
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
  room,
  pageIndex,
  onPageChange,
}: {
  readonly doc: PdfDocumentModel;
  readonly room: { readonly width: number; readonly height: number };
  readonly pageIndex: number;
  readonly onPageChange: (index: number) => void;
}): React.ReactElement {
  const t = useTranslation();
  const page = doc.pages[pageIndex] ?? doc.pages[0];
  const dim = page ? effectivePageSize(page) : { width: 612, height: 792 };
  const scale = Math.min((room.width - 110) / dim.width, (room.height - 44) / dim.height);
  const w = Math.max(80, Math.round(dim.width * scale));

  return (
    <Row
      gapPx={12}
      align="center"
      justify="center"
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <Stack align="center" gapPx={8}>
        {page && <PdfPageThumb page={page} width={w} />}
        {doc.pages.length > 1 && (
          <Row gapPx={8} align="center">
            <Button
              size="sm"
              variant="secondary"
              disabled={pageIndex <= 0}
              onClick={() => onPageChange(pageIndex - 1)}
            >
              {t('Prev')}
            </Button>
            <Text size={11} mono tone="secondary">
              {t('Page {page} / {count}', {
                page: pageIndex + 1,
                count: doc.pages.length,
              })}
            </Text>
            <Button
              size="sm"
              variant="secondary"
              disabled={pageIndex >= doc.pages.length - 1}
              onClick={() => onPageChange(pageIndex + 1)}
            >
              {t('Next')}
            </Button>
          </Row>
        )}
      </Stack>
      {doc.pages.length > 1 && (
        <ScrollView
          style={{ layout: { width: px(78), height: px(room.height), flexShrink: 0 } }}
          shadowSizePx={0}
        >
          <Stack gapPx={8} align="center" style={{ layout: { padding: insets(4) } }}>
            {doc.pages.map((p, idx) => (
              <Pressable
                key={p.id}
                ariaLabel={t('Open Page {page}', { page: idx + 1 })}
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
