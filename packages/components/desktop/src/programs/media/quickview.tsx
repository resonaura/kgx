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
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import {
  Box,
  Button,
  FolderIcon,
  Image,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  Stack,
  Text,
  useKgxUi,
  type FileEntry,
} from '@kgx/ui';
import { parseClip, type CinemaClip } from './clips.js';
import { QuickPdfCanvas, QuickVideoPlayer } from './quickview-media.js';
import { FileThumbnail } from './thumbnails.js';
import {
  bytesToDataUrl,
  fileKindLabel,
  mediaKindOf,
  mimeOf,
  type MediaBridge,
  type MediaEntry,
} from './types.js';
import { parsePdf } from '../viewer/pdf/parser.js';
import type { PdfDocumentModel } from '../viewer/pdf/types.js';

export interface QuickViewProps {
  readonly entry: FileEntry;
  readonly siblings: readonly FileEntry[];
  readonly media: MediaBridge;
  readonly onSelect: (entry: FileEntry) => void;
  readonly onClose: () => void;
  readonly onOpenInViewer?: (entry: FileEntry, siblings: readonly FileEntry[]) => void;
}

type LoadedPreview =
  | { readonly kind: 'folder' }
  | { readonly kind: 'image'; readonly src: string }
  | { readonly kind: 'video'; readonly clip: CinemaClip | null; readonly bytes: Uint8Array }
  | { readonly kind: 'pdf'; readonly doc: PdfDocumentModel }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'other' };

function formatBytes(size?: number): string {
  if (size === undefined || !Number.isFinite(size)) return '';
  if (size < 1000) return `${size} B`;
  if (size < 1_000_000) return `${(size / 1000).toFixed(1)} KB`;
  return `${(size / 1_000_000).toFixed(1)} MB`;
}

/** Apple Quick Look floating preview overlay inside Files with spring animation and keyboard navigation. */
export function QuickViewOverlay({
  entry,
  siblings,
  media,
  onSelect,
  onClose,
  onOpenInViewer,
}: QuickViewProps): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const [loaded, setLoaded] = React.useState<LoadedPreview | null>(null);
  const [pdfPage, setPdfPage] = React.useState(0);
  const [indexSheet, setIndexSheet] = React.useState(false);
  const [dims, setDims] = React.useState<{ width: number; height: number } | null>(null);
  const rootRef = React.useRef<unknown>(null);

  React.useEffect(() => {
    const node = rootRef.current;
    if (node && typeof node === 'object' && 'focus' in node && typeof node.focus === 'function') {
      (node.focus as () => void)();
    }
  }, [entry.id]);

  React.useEffect(() => {
    setPdfPage(0);
    setDims(null);
    if (entry.type === 'directory') {
      setLoaded({ kind: 'folder' });
      return undefined;
    }
    const kind = mediaKindOf(entry.name);
    if (kind === 'other') {
      setLoaded({ kind: 'other' });
      return undefined;
    }
    let alive = true;
    setLoaded(null);
    void media
      .read(entry.id)
      .then(async (bytes) => {
        if (!alive) return;
        if (kind === 'image') {
          setLoaded({ kind: 'image', src: bytesToDataUrl(bytes, mimeOf(entry.name)) });
        } else if (kind === 'video') {
          setLoaded({ kind: 'video', clip: parseClip(bytes), bytes });
        } else if (kind === 'pdf') {
          const doc = await parsePdf(bytes);
          if (alive) setLoaded({ kind: 'pdf', doc });
        } else {
          setLoaded({ kind: 'text', text: new TextDecoder().decode(bytes) });
        }
      })
      .catch(() => {
        if (alive) setLoaded({ kind: 'other' });
      });
    return () => {
      alive = false;
    };
  }, [entry.id, entry.name, entry.type, media]);

  const currentIdx = Math.max(
    0,
    siblings.findIndex((item) => item.id === entry.id),
  );
  const step = (delta: -1 | 1): void => {
    if (siblings.length <= 1) return;
    const next = siblings[(currentIdx + delta + siblings.length) % siblings.length];
    if (next) onSelect(next);
  };

  const openViewer = (): void => {
    if (onOpenInViewer) {
      onOpenInViewer(entry, siblings);
    } else if (media.openInViewer) {
      const list: readonly MediaEntry[] = siblings
        .filter((item) => item.type === 'file')
        .map((item) => ({
          id: item.id,
          name: item.name,
          kind: mediaKindOf(item.name),
          size: item.size,
          modified: item.modified,
        }));
      media.openInViewer(entry.id, list);
    }
    onClose();
  };

  const glass = React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(colorToken('surfaceElevated'))
        : createGlassSurfaceMaterial(theme, { variant: 'regular', refractionStrength: 10 }),
    [theme, viewport.reducedTransparency],
  );

  const meta =
    entry.type === 'directory'
      ? `Folder${entry.childCount !== undefined ? ` · ${entry.childCount} items` : ''}`
      : [
          fileKindLabel(entry.name),
          dims ? `${dims.width}×${dims.height}` : '',
          loaded?.kind === 'pdf' ? `${loaded.doc.pages.length} pages` : '',
          formatBytes(entry.size),
        ]
          .filter(Boolean)
          .join(' · ');

  return (
    <Box
      boxRef={rootRef}
      role="dialog"
      ariaModal
      ariaLabel={`Quick Look: ${entry.name}`}
      dataKind="quick-view"
      tabIndex={0}
      onBackdropPress={onClose}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          event.stopPropagation();
          step(-1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          event.stopPropagation();
          step(1);
        } else if (event.key === 'ArrowUp' && loaded?.kind === 'pdf') {
          event.preventDefault();
          event.stopPropagation();
          setPdfPage((p) => Math.max(0, p - 1));
        } else if (event.key === 'ArrowDown' && loaded?.kind === 'pdf') {
          event.preventDefault();
          event.stopPropagation();
          setPdfPage((p) => Math.min(loaded.doc.pages.length - 1, p + 1));
        } else if (event.key === 'Enter' && entry.type === 'file') {
          event.preventDefault();
          event.stopPropagation();
          openViewer();
        }
      }}
      motion={{
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        durationMs: viewport.reducedMotion ? 80 : 180,
        ease: 'easeOut',
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: insets(20),
          zIndex: 60,
        },
        material: new SolidMaterial(rgba(8, 10, 16, 0.42)),
      }}
    >
      <Box
        stopPropagation
        motion={{
          initial: viewport.reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 14 },
          animate: { opacity: 1, scale: 1, y: 0 },
          durationMs: viewport.reducedMotion ? 90 : 230,
          ease: [0.22, 1, 0.36, 1],
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            width: pct(92),
            maxWidth: px(680),
            height: pct(90),
            maxHeight: px(460),
            overflow: 'hidden',
          },
          corners: corners(16, 'round'),
          material: glass,
          border: { width: 1, style: 'solid', color: colorToken('separator') },
          shadows: [{ offsetX: 0, offsetY: 20, blurRadius: 48, color: rgba(0, 0, 0, 0.42) }],
        }}
      >
        <Row
          gapPx={8}
          align="center"
          style={{
            layout: { height: px(46), padding: insets(0, 12), flexShrink: 0 },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { bottom: { width: 1, color: colorToken('separator') } },
            },
          }}
        >
          <Pressable
            ariaLabel="Close Quick Look"
            onActivate={onClose}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(26),
                height: px(26),
              },
              corners: corners(13, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.08)),
              states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
            }}
          >
            <KgxIcon name="close" size={13} />
          </Pressable>

          {siblings.length > 1 && (
            <Row gapPx={2} align="center">
              <Pressable
                ariaLabel="Previous item"
                onActivate={() => step(-1)}
                style={{
                  layout: { padding: insets(4) },
                  corners: corners(8, 'round'),
                  material: new SolidMaterial(transparentColor),
                  states: {
                    hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                  },
                }}
              >
                <KgxIcon name="chevron-left" size={14} />
              </Pressable>
              <Pressable
                ariaLabel="Next item"
                onActivate={() => step(1)}
                style={{
                  layout: { padding: insets(4) },
                  corners: corners(8, 'round'),
                  material: new SolidMaterial(transparentColor),
                  states: {
                    hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                  },
                }}
              >
                <KgxIcon name="chevron-right" size={14} />
              </Pressable>
              <Pressable
                ariaLabel="Toggle Index Sheet"
                ariaPressed={indexSheet}
                onActivate={() => setIndexSheet((s) => !s)}
                style={{
                  layout: { padding: insets(4) },
                  corners: corners(8, 'round'),
                  material: new SolidMaterial(
                    indexSheet ? colorToken('selectionHighlight') : transparentColor,
                  ),
                }}
              >
                <KgxIcon name="layout-grid" size={14} />
              </Pressable>
            </Row>
          )}

          <Stack gapPx={0} align="center" style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
              {entry.name}
            </Text>
            {meta && (
              <Text size={10} tone="secondary" style={{ typography: { truncate: true } }}>
                {meta}
              </Text>
            )}
          </Stack>

          {entry.type === 'file' && (
            <Button size="sm" variant="primary" onClick={openViewer}>
              Open in Viewer
            </Button>
          )}
        </Row>

        <Box
          style={{
            layout: {
              flexGrow: 1,
              minHeight: px(0),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: insets(16),
              overflow: 'hidden',
            },
          }}
        >
          {indexSheet ? (
            <ScrollView style={{ layout: { width: pct(100), height: pct(100) } }}>
              <Row wrap gapPx={12} align="start" style={{ layout: { padding: insets(6) } }}>
                {siblings.map((item) => (
                  <Pressable
                    key={item.id}
                    ariaLabel={item.name}
                    onActivate={() => {
                      onSelect(item);
                      setIndexSheet(false);
                    }}
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'column',
                        alignItems: 'center',
                        gap: px(4),
                        width: px(108),
                        padding: insets(6),
                      },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(
                        item.id === entry.id ? colorToken('selectionHighlight') : transparentColor,
                      ),
                    }}
                  >
                    {item.type === 'directory' ? (
                      <FolderIcon size={56} filled />
                    ) : (
                      <FileThumbnail id={item.id} name={item.name} bridge={media} size={74} />
                    )}
                    <Text
                      size={10}
                      style={{ layout: { maxWidth: px(96) }, typography: { truncate: true } }}
                    >
                      {item.name}
                    </Text>
                  </Pressable>
                ))}
              </Row>
            </ScrollView>
          ) : !loaded ? (
            <Text size={12} tone="secondary">
              Loading preview…
            </Text>
          ) : loaded.kind === 'image' ? (
            <Box
              key={entry.id}
              motion={{
                initial: { opacity: 0.3, scale: 0.96 },
                animate: { opacity: 1, scale: 1 },
                durationMs: 170,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{
                layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
                corners: corners(8, 'round'),
              }}
            >
              <Image
                src={loaded.src}
                alt={entry.name}
                objectFit="contain"
                onLoad={setDims}
                style={{ layout: { width: pct(100), height: pct(100) } }}
              />
            </Box>
          ) : loaded.kind === 'video' ? (
            <QuickVideoPlayer clip={loaded.clip} bytes={loaded.bytes} name={entry.name} />
          ) : loaded.kind === 'pdf' ? (
            <QuickPdfCanvas doc={loaded.doc} pageIndex={pdfPage} onPageChange={setPdfPage} />
          ) : loaded.kind === 'text' ? (
            <ScrollView style={{ layout: { width: pct(100), height: pct(100) } }}>
              <Box
                style={{
                  layout: { padding: insets(16, 20) },
                  corners: corners(10, 'round'),
                  material: new SolidMaterial(colorToken('surface')),
                  border: { width: 1, style: 'solid', color: colorToken('separator') },
                }}
              >
                <Text size={12} mono style={{ typography: { lineHeight: 1.55 } }}>
                  {loaded.text}
                </Text>
              </Box>
            </ScrollView>
          ) : loaded.kind === 'folder' ? (
            <Stack align="center" gapPx={10}>
              <FolderIcon size={110} filled />
              <Text size={16} weight={600}>
                {entry.name}
              </Text>
              <Text size={12} tone="secondary">
                {meta}
              </Text>
            </Stack>
          ) : (
            <Stack align="center" gapPx={8}>
              <KgxIcon name="file" size={64} color={colorToken('textSecondary')} />
              <Text size={14} weight={600}>
                {entry.name}
              </Text>
              <Text size={12} tone="secondary">
                {meta || 'No quick preview available'}
              </Text>
            </Stack>
          )}
        </Box>
      </Box>
    </Box>
  );
}
