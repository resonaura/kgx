/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useRef, useState } from 'react';
import { insets, pct, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../styles/sheet.js';
import { Text } from '../primitives/elements.js';
import { Image, ProgressiveBlur } from '../primitives/media.js';

const FILL: UiStyleSpec = {
  layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
};
const REVEAL_MS = 460;

/**
 * Scales a decoded image down to cover `width`×`height` device pixels, halving in steps so a
 * large reduction does not ring. Resolves `undefined` when the saving would be under 15 %.
 */
export async function downscaleImage(
  image: HTMLImageElement,
  width: number,
  height: number,
): Promise<Blob | null | undefined> {
  const ratio = Math.min(1, Math.max(width / image.naturalWidth, height / image.naturalHeight));
  if (ratio >= 0.85 || !width || !height) return undefined;
  const targetWidth = Math.max(1, Math.round(image.naturalWidth * ratio));
  const targetHeight = Math.max(1, Math.round(image.naturalHeight * ratio));
  let source: CanvasImageSource = image;
  let sourceWidth = image.naturalWidth;
  let sourceHeight = image.naturalHeight;
  while (sourceWidth > targetWidth * 2) {
    const pass = document.createElement('canvas');
    pass.width = Math.max(targetWidth, Math.floor(sourceWidth / 2));
    pass.height = Math.max(targetHeight, Math.floor(sourceHeight / 2));
    const context = pass.getContext('2d');
    if (!context) return undefined;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'medium';
    context.drawImage(source, 0, 0, pass.width, pass.height);
    source = pass;
    sourceWidth = pass.width;
    sourceHeight = pass.height;
  }
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, targetWidth, targetHeight);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export interface SmoothImageProps {
  readonly src?: string;
  readonly alt: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly objectFit?: 'cover' | 'contain' | 'fill';
  /** Downscale each frame to the element's size before showing it (for frequent refreshes). */
  readonly thumbnail?: boolean;
  readonly progressiveBlur?: boolean;
  /** Called with the `src` whose frame is now shown. */
  readonly onLoad?: (source: string) => void;
}

/**
 * Image that changes source without flashing (DOM only): each frame is decoded before it is
 * shown, and the previous frame stays underneath until the new one has faded in. A source that
 * fails to load leaves the last frame in place.
 */
export function SmoothImage({
  src,
  alt,
  className,
  style,
  objectFit = 'cover',
  thumbnail = false,
  progressiveBlur = false,
  onLoad,
}: SmoothImageProps) {
  const host = useRef<HTMLSpanElement>(null);
  const loaded = useRef(onLoad);
  loaded.current = onLoad;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [frame, setFrame] = useState<{ url: string; source: string; previous?: string }>();
  const [revealed, setRevealed] = useState<string>();
  const owned = useRef<string[]>([]);
  useEffect(() => {
    if (!thumbnail || !host.current) return;
    let timer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.round(entry.contentRect.width * dpr);
        const height = Math.round(entry.contentRect.height * dpr);
        setSize((old) =>
          Math.abs(old.width - width) < 8 && Math.abs(old.height - height) < 8
            ? old
            : { width, height },
        );
      }, 100);
    });
    observer.observe(host.current);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [thumbnail]);
  useEffect(() => {
    if (!src || (thumbnail && !size.width)) return;
    let cancelled = false;
    const image = new window.Image();
    image.decoding = 'async';
    image.src = src;
    void image
      .decode()
      .then(async () => {
        if (cancelled) return;
        const blob = thumbnail ? await downscaleImage(image, size.width, size.height) : undefined;
        if (cancelled) return;
        const url = blob ? URL.createObjectURL(blob) : src;
        if (blob) owned.current.push(url);
        setFrame((old) => (old?.url === url ? old : { url, source: src, previous: old?.url }));
        // Only the two displayed layers are kept; older object URLs are no longer referenced.
        while (owned.current.length > 2) {
          const stale = owned.current.shift();
          if (stale) URL.revokeObjectURL(stale);
        }
      })
      .catch(() => {
        // A failed refresh keeps the last decoded frame on screen.
      });
    return () => {
      cancelled = true;
    };
  }, [src, thumbnail, size.width, size.height]);
  useEffect(() => {
    if (!frame) return;
    const next = requestAnimationFrame(() => setRevealed(frame.url));
    return () => cancelAnimationFrame(next);
  }, [frame]);
  useEffect(
    () => () => {
      for (const url of owned.current) URL.revokeObjectURL(url);
    },
    [],
  );
  return (
    <Text
      textRef={host}
      className={className}
      style={composeStyles(
        {
          layout: {
            display: 'block',
            position: 'relative',
            width: pct(100),
            height: pct(100),
            overflow: 'hidden',
          },
        },
        style,
      )}
    >
      {frame?.previous && (
        <Image src={frame.previous} alt="" ariaHidden objectFit={objectFit} style={FILL} />
      )}
      {frame && (
        <Image
          key={frame.url}
          src={frame.url}
          alt={alt}
          objectFit={objectFit}
          style={{ ...FILL, opacity: revealed === frame.url ? 1 : 0, transitionMs: REVEAL_MS }}
          onLoad={() => loaded.current?.(frame.source)}
        />
      )}
      {frame && progressiveBlur && <ProgressiveBlur maxRadius={12} start={0.35} style={FILL} />}
    </Text>
  );
}
