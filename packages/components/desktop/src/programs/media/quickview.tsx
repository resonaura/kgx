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
  KgxIcon,
  KgxSpinner,
  Pressable,
  Row,
  ScrollView,
  Stack,
  Text,
  useKgxUi,
  type FileEntry,
  type FileSystemAdapter,
  formatFileSize,
  itemCount,
  useUiLanguage,
} from '@kgx/ui';
import { previewOf, type Preview } from './preview.js';
import { APP_PANEL, isApp } from './quickview-app.js';
import { QuickViewBody } from './quickview-body.js';
import { ShareButton } from './share.js';
import { FileThumbnail } from './thumbnails.js';
import { fileKindLabel, type MediaBridge } from './types.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

export interface QuickViewProps {
  readonly entry: FileEntry;
  readonly beside: readonly FileEntry[];
  readonly media: MediaBridge;
  /** Tells which program opens the entry. */
  readonly disk?: FileSystemAdapter;
  readonly onSelect: (entry: FileEntry) => void;
  readonly onClose: () => void;
  readonly onOpen: (entry: FileEntry) => void;
}

const BAR = 46;

/** What is in an entry, over the files. The arrows go on to the next one, Space puts it away. */
export function QuickView({
  entry,
  beside,
  media,
  disk,
  onSelect,
  onClose,
  onOpen,
}: QuickViewProps): React.ReactElement {
  const language = useUiLanguage();
  const localize = useLocalize();
  const t = useTranslation();
  const { theme, viewport } = useKgxUi();
  const [loaded, setLoaded] = React.useState<Preview | null>(null);
  const [pdfPage, setPdfPage] = React.useState(0);
  const [indexSheet, setIndexSheet] = React.useState(false);
  const [dims, setDims] = React.useState<{ width: number; height: number } | null>(null);
  const [trouble, setTrouble] = React.useState('');
  const [outer, setOuter] = React.useState({ width: 760, height: 520 });
  // Around the picture are the edges of the panel and its bar.
  const app = isApp(entry);
  const most = app && !indexSheet ? APP_PANEL : { width: 920, height: 720 };
  const panel = {
    width: Math.round(Math.min(most.width, outer.width - 40)),
    height: Math.round(Math.min(most.height, outer.height - 40)),
  };
  const room = { width: panel.width - 24, height: panel.height - BAR - 24 };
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
    setTrouble('');
    if (entry.type === 'directory') {
      setLoaded({ kind: 'folder' });
      return undefined;
    }
    if (isApp(entry)) {
      setLoaded({ kind: 'app' });
      return undefined;
    }
    let alive = true;
    setLoaded(null);
    media
      .read(entry.id)
      .then((bytes) => previewOf(entry.name, bytes))
      .then(
        (preview) => {
          if (alive) setLoaded(preview);
        },
        (error: unknown) => {
          if (!alive) return;
          setTrouble(error instanceof Error ? error.message : String(error));
          setLoaded({ kind: 'other' });
        },
      );
    return () => {
      alive = false;
    };
  }, [entry.id, entry.name, entry.type, entry.kind, media]);

  const currentIdx = Math.max(
    0,
    beside.findIndex((item) => item.id === entry.id),
  );
  const step = (delta: -1 | 1): void => {
    if (beside.length <= 1) return;
    const next = beside[(currentIdx + delta + beside.length) % beside.length];
    if (next) onSelect(next);
  };

  const [opener, setOpener] = React.useState<string>();
  React.useEffect(() => {
    let alive = true;
    setOpener(undefined);
    if (isApp(entry)) return undefined;
    disk?.openers?.(entry).then(
      ([first]) => {
        if (alive && first?.other !== true) setOpener(first?.name);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [disk, entry]);

  const glass = React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(colorToken('surfaceElevated'))
        : createGlassSurfaceMaterial(theme, { variant: 'regular', refractionStrength: 10 }),
    [theme, viewport.reducedTransparency],
  );

  const meta =
    entry.type === 'directory'
      ? [
          t('Folder'),
          ...(entry.childCount === undefined ? [] : [itemCount(entry.childCount, language)]),
        ].join(' · ')
      : [
          localize(fileKindLabel(entry.name)),
          dims ? `${dims.width}×${dims.height}` : '',
          loaded?.kind === 'pdf' ? t('Pages: {count}', { count: loaded.doc.pages.length }) : '',
          entry.size === undefined ? '' : formatFileSize(entry.size, language),
        ]
          .filter(Boolean)
          .join(' · ');

  return (
    <Box
      boxRef={rootRef}
      role="dialog"
      ariaModal
      ariaLabel={t('Quick View: {name}', { name: entry.name })}
      dataKind="quick-view"
      tabIndex={0}
      onBackdropPress={onClose}
      onLayout={setOuter}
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
        } else if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
          onOpen(entry);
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
          zIndex: 60,
        },
        material: new SolidMaterial(transparentColor),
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
            width: px(panel.width),
            height: px(panel.height),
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
            layout: { height: px(BAR), padding: insets(0, 12), flexShrink: 0 },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { bottom: { width: 1, color: colorToken('separator') } },
            },
          }}
        >
          <Pressable
            ariaLabel={t('Close Quick View')}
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

          {beside.length > 1 && (
            <Row gapPx={2} align="center">
              <Pressable
                ariaLabel={t('Previous item')}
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
                ariaLabel={t('Next item')}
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
                ariaLabel={t('Toggle Index Sheet')}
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
            {!app && (
              <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                {entry.name}
              </Text>
            )}
            {meta && !app && (
              <Text size={10} tone="secondary" style={{ typography: { truncate: true } }}>
                {meta}
              </Text>
            )}
          </Stack>

          <ShareButton entry={entry} media={media} />
          <Button size="sm" variant="primary" onClick={() => onOpen(entry)}>
            {app
              ? t('Open {name}', { name: entry.name })
              : opener === undefined
                ? t('Open')
                : t('Open with {name}', { name: opener })}
          </Button>
        </Row>

        <Box
          style={{
            layout: {
              flexGrow: 1,
              minHeight: px(0),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: insets(12),
              overflow: 'hidden',
            },
            material: new SolidMaterial(colorToken('surfaceElevated', 0.85)),
          }}
        >
          {indexSheet ? (
            <ScrollView style={{ layout: { width: pct(100), height: pct(100) } }}>
              <Row wrap gapPx={12} align="start" style={{ layout: { padding: insets(6) } }}>
                {beside.map((item) => (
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
                    {typeof item.icon === 'function' ? (
                      item.icon(74)
                    ) : item.type === 'directory' ? (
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
          ) : loaded ? (
            <QuickViewBody
              entry={entry}
              loaded={loaded}
              meta={trouble || meta || t('There is no preview of this file.')}
              room={room}
              pdfPage={pdfPage}
              onPdfPage={setPdfPage}
              onSize={setDims}
            />
          ) : (
            <KgxSpinner size={20} />
          )}
        </Box>
      </Box>
    </Box>
  );
}
