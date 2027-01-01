/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FileArt } from './art/paper.js';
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
import { Box, CanvasSurface, Image, KgxIcon, Row, Text } from '@kgx/ui';
import {
  asCanvasLike,
  mediaKindOf,
  pixelRatio,
  presentCanvas,
  sharpContext,
  type MediaBridge,
} from './types.js';
import { isDocument } from './preview.js';
import { invalidateThumbnails, useThumbnail } from './thumb-cache.js';
import { renderMarkupLayer } from '../viewer/markup/draw.js';
import { usePaper } from '../viewer/pdf/paper.js';
import { effectivePageSize, type PdfPageModel } from '../viewer/pdf/types.js';
import { useTranslation } from '../../locale/i18n.js';

export { invalidateThumbnails };

/** What is in images, movies, PDFs, and text documents across all view sizes. */
export const FileThumbnail = React.memo(function FileThumbnail({
  id,
  name,
  bridge,
  size,
  fileBytes,
  revision = 0,
}: {
  readonly id: string;
  readonly name: string;
  readonly bridge: MediaBridge;
  readonly size: number;
  readonly fileBytes?: number | undefined;
  readonly revision?: number;
}): React.ReactElement {
  const t = useTranslation();
  const kind = mediaKindOf(name);
  const thumb = useThumbnail(id, name, bridge, revision, fileBytes);
  const tiny = size <= 20;
  // Smooth fade-in when a thumbnail finishes loading asynchronously (instant for cache hits).
  const [shown, setShown] = React.useState(() => Boolean(thumb?.src && !thumb.fresh));
  React.useEffect(() => {
    if (!thumb?.src) {
      setShown(false);
      return undefined;
    }
    if (!thumb.fresh) {
      setShown(true);
      return undefined;
    }
    setShown(false);
    const timer = setTimeout(() => setShown(true), 16);
    return () => clearTimeout(timer);
  }, [thumb?.src, thumb?.fresh]);
  const fadeStyle = {
    layout: { width: pct(100), height: pct(100) },
    opacity: shown ? 1 : 0,
    transition: { durationMs: 180, easing: 'ease-out' as const, properties: ['opacity' as const] },
  };

  if (kind === 'image') {
    if (!thumb?.src) return <FileArt name={name} size={size} />;
    const radius = tiny ? 3 : Math.min(8, Math.round(size * 0.1));
    return (
      <Box
        dataKind="file-thumbnail-image"
        style={{
          layout: {
            position: 'relative',
            width: px(size),
            height: px(Math.round(size * 0.82)),
            overflow: 'hidden',
            flexShrink: 0,
          },
          corners: corners(radius, 'round'),
          material: new SolidMaterial(colorToken('surfaceElevated')),
          border: {
            width: tiny ? 0.75 : 1.5,
            style: 'solid',
            color: rgba(255, 255, 255, tiny ? 0.35 : 0.72),
          },
          ...(tiny
            ? {}
            : {
                shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: rgba(0, 0, 0, 0.24) }],
              }),
        }}
      >
        <Image src={thumb.src} alt={name} objectFit="cover" style={fadeStyle} />
      </Box>
    );
  }

  if (kind === 'video') {
    if (!thumb?.src) return <FileArt name={name} size={size} />;
    const h = Math.round(size * 0.74);
    const radius = tiny ? 3 : Math.min(9, Math.round(size * 0.12));
    return (
      <Box
        dataKind="file-thumbnail-video"
        style={{
          layout: {
            position: 'relative',
            width: px(size),
            height: px(h),
            overflow: 'hidden',
            flexShrink: 0,
          },
          corners: corners(radius, 'round'),
          material: new SolidMaterial(rgba(14, 16, 24)),
          border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.22) },
          ...(tiny
            ? {}
            : {
                shadows: [{ offsetX: 0, offsetY: 3, blurRadius: 10, color: rgba(0, 0, 0, 0.3) }],
              }),
        }}
      >
        <Image src={thumb.src} alt={name} objectFit="cover" style={fadeStyle} />
        {size >= 36 && (
          <Row
            justify="center"
            align="center"
            style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}
          >
            <Row
              justify="center"
              align="center"
              style={{
                layout: {
                  width: px(Math.max(18, Math.round(size * 0.34))),
                  height: px(Math.max(18, Math.round(size * 0.34))),
                },
                corners: corners(99, 'round'),
                material: new SolidMaterial(rgba(12, 14, 22, 0.62)),
                border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.45) },
              }}
            >
              <KgxIcon
                name="play"
                size={Math.max(9, Math.round(size * 0.16))}
                color={rgba(255, 255, 255)}
              />
            </Row>
          </Row>
        )}
        {size >= 48 && thumb?.duration && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { right: px(4), bottom: px(3) },
                padding: insets(1, 4),
              },
              corners: corners(4, 'round'),
              material: new SolidMaterial(rgba(8, 10, 16, 0.76)),
            }}
          >
            <Text size={9} weight={600} style={{ typography: { color: rgba(255, 255, 255) } }}>
              {thumb.duration}
            </Text>
          </Box>
        )}
      </Box>
    );
  }

  if (kind === 'pdf') {
    if (!thumb?.src) return <FileArt name={name} size={size} />;
    const w = Math.round(size * 0.78);
    const radius = tiny ? 2 : Math.min(6, Math.round(size * 0.08));
    return (
      <Box
        dataKind="file-thumbnail-pdf"
        style={{
          layout: {
            position: 'relative',
            width: px(w),
            height: px(size),
            overflow: 'hidden',
            flexShrink: 0,
          },
          corners: corners(radius, 'round'),
          material: new SolidMaterial(rgba(255, 255, 255)),
          border: { width: 1, style: 'solid', color: rgba(0, 0, 0, 0.14) },
          ...(tiny
            ? {}
            : {
                shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: rgba(0, 0, 0, 0.2) }],
              }),
        }}
      >
        <Image src={thumb.src} alt={name} objectFit="cover" style={fadeStyle} />
        {size >= 40 && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(3), bottom: px(3) },
                padding: insets(1, 4),
              },
              corners: corners(3, 'round'),
              material: new SolidMaterial(rgba(220, 48, 42, 0.92)),
            }}
          >
            <Text size={8} weight={700} style={{ typography: { color: rgba(255, 255, 255) } }}>
              {thumb?.pageCount && thumb.pageCount > 1
                ? t('PDF · {count}', { count: thumb.pageCount })
                : 'PDF'}
            </Text>
          </Box>
        )}
      </Box>
    );
  }

  if ((kind === 'text' || isDocument(name)) && !tiny) {
    const w = Math.round(size * 0.78);
    return (
      <Box
        dataKind="file-thumbnail-text"
        style={{
          layout: {
            width: px(w),
            height: px(size),
            overflow: 'hidden',
            padding: insets(Math.max(4, Math.round(size * 0.1))),
            display: 'flex',
            direction: 'column',
            gap: px(2),
            flexShrink: 0,
          },
          corners: corners(Math.min(6, Math.round(size * 0.08)), 'round'),
          material: new SolidMaterial(rgba(252, 252, 250)),
          border: { width: 1, style: 'solid', color: rgba(0, 0, 0, 0.12) },
          shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 7, color: rgba(0, 0, 0, 0.16) }],
        }}
      >
        {(thumb?.lines && thumb.lines.length > 0 ? thumb.lines : [name]).map((line, i) => (
          <Text
            key={i}
            size={Math.max(5, Math.min(9, Math.round(size * 0.095)))}
            style={{ typography: { color: rgba(42, 46, 54), truncate: true, lineHeight: 1.25 } }}
          >
            {line}
          </Text>
        ))}
      </Box>
    );
  }

  return <FileArt name={name} size={size} />;
});

/** A page of a PDF with its markup, as wide as it is asked to be. */
export function PdfPageThumb({
  page,
  width = 112,
}: {
  readonly page: PdfPageModel;
  readonly width?: number;
}): React.ReactElement {
  const dim = effectivePageSize(page);
  const scale = width / Math.max(1, dim.width);
  const height = Math.max(1, Math.round(dim.height * scale));
  const canvasRef = React.useRef<unknown>(null);
  const paper = usePaper(page, scale * pixelRatio());

  const paint = React.useCallback(
    (node: unknown) => {
      const canvas = asCanvasLike(node);
      const ctx = canvas && sharpContext(canvas, width, height);
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      if (paper) ctx.drawImage(paper, 0, 0, width, height);
      renderMarkupLayer(ctx, page.markup, width, height, { unit: scale });
      presentCanvas(canvas);
    },
    [page, paper, scale, width, height],
  );

  React.useLayoutEffect(() => {
    paint(canvasRef.current);
  }, [paint]);

  return (
    <Box
      style={{
        layout: { width: px(width), height: px(height), overflow: 'hidden', flexShrink: 0 },
        corners: corners(5, 'round'),
        material: new SolidMaterial(rgba(255, 255, 255)),
        border: { width: 0.75, style: 'solid', color: rgba(0, 0, 0, 0.16) },
        shadows: [{ offsetX: 0, offsetY: 2, blurRadius: 8, color: rgba(0, 0, 0, 0.18) }],
      }}
    >
      <CanvasSurface
        canvasRef={canvasRef}
        onCanvasReady={paint}
        width={width}
        height={height}
        ariaHidden
        style={{
          layout: { width: px(width), height: px(height) },
          material: new SolidMaterial(transparentColor),
        }}
      />
    </Box>
  );
}
