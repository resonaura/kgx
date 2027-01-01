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
import { audioMime, mediaKindOf, fileKindLabel, type MediaBridge } from './types.js';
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

const BAR = 38;
const rotate = {
  width: 24,
  height: 24,
  body: '<path fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" d="M20 10V8a5 5 0 0 0-5-5H10m3-2-3 2 3 3M5 9h10q2 0 2 2v9q0 2-2 2H5q-2 0-2-2v-9q0-2 2-2Z"/>',
};
const expand = {
  width: 16,
  height: 16,
  body: '<path fill="currentColor" d="M2 2h9L2 11zm12 12H5l9-9z"/>',
};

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
  const [expanded, enlarge] = React.useState(false);
  const [angle, turn] = React.useState(0);
  const picture = loaded?.kind === 'image' && !indexSheet;
  const gap = expanded ? 8 : 40;
  const most = app && !indexSheet ? APP_PANEL : { width: 1030, height: 760 };
  const panel = {
    width: Math.max(1, Math.min(outer.width - gap, expanded ? Infinity : most.width)),
    height: Math.max(BAR + 8, Math.min(outer.height - gap, expanded ? Infinity : most.height)),
  };
  if (picture && dims && dims.width > 0 && dims.height > 0 && !expanded) {
    const aspect = angle % 180 === 0 ? dims.width / dims.height : dims.height / dims.width;
    panel.width = Math.min(
      panel.width,
      Math.max(370, Math.round((panel.height - BAR - 7) * aspect) + 12),
    );
    panel.height = Math.min(panel.height, Math.round((panel.width - 12) / aspect) + BAR + 7);
  }
  const inset = picture ? 0 : 10;
  const room = {
    width: Math.max(1, panel.width - 12 - inset * 2),
    height: Math.max(1, panel.height - BAR - 7 - inset * 2),
  };
  const rotateLeft = () => turn((value) => (value - 90) % 360);
  const measure = React.useCallback(
    (next: { width: number; height: number }) =>
      setDims((old) => (old?.width === next.width && old.height === next.height ? old : next)),
    [],
  );
  const rootRef = React.useRef<unknown>(null);

  React.useEffect(() => {
    const node = rootRef.current;
    if (node && typeof node === 'object' && 'focus' in node && typeof node.focus === 'function') {
      (node.focus as () => void)();
    }
  }, [entry.id]);

  React.useLayoutEffect(() => {
    turn(0);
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
    const path = media.moviePath?.(entry.id);
    if (path && media.openAudio && audioMime(entry.name)) {
      setLoaded({ kind: 'audio', source: path });
      return;
    }
    if (
      path &&
      media.openMovie &&
      mediaKindOf(entry.name) === 'video' &&
      (entry.size ?? Infinity) > 4096
    ) {
      setLoaded({ kind: 'movie', path });
      return;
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
  }, [entry.id, entry.name, entry.type, entry.kind, entry.size, entry.modified, media]);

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

  const tool = (label: string, icon: React.ReactNode, press: () => void, pressed?: boolean) => (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaPressed={pressed}
      onActivate={press}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(24),
          height: px(24),
          flexShrink: 0,
        },
        corners: corners(12),
        material: new SolidMaterial(pressed ? colorToken('selectionHighlight') : transparentColor),
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      {icon}
    </Pressable>
  );
  const dot = (icon: React.ReactNode) => (
    <Box
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(13),
          height: px(13),
        },
        corners: corners(7),
        material: new SolidMaterial(colorToken('textPrimary', 0.65)),
      }}
    >
      {icon}
    </Box>
  );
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
        } else if (picture && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'l') {
          event.preventDefault();
          event.stopPropagation();
          rotateLeft();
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
          corners: corners(19, 'round'),
          material: glass,
          border: { width: 1, style: 'solid', color: colorToken('separator') },
          shadows: [{ offsetX: 0, offsetY: 20, blurRadius: 48, color: rgba(0, 0, 0, 0.42) }],
        }}
      >
        <Row
          gapPx={2}
          align="center"
          style={{ layout: { height: px(BAR), padding: insets(0, 7), flexShrink: 0 } }}
        >
          {tool(
            t('Close Quick View'),
            dot(
              <KgxIcon
                name="close"
                size={10}
                strokeWidth={3}
                color={colorToken('surfaceElevated')}
              />,
            ),
            onClose,
          )}
          {tool(
            localize(expanded ? 'Collapse' : 'Expand'),
            dot(<KgxIcon icon={expand} size={9} color={colorToken('surfaceElevated')} />),
            () => enlarge(!expanded),
          )}
          <Box
            title={meta}
            style={{
              layout: { minWidth: px(0), flexGrow: 1, flexShrink: 1, padding: insets(0, 5) },
            }}
          >
            <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
              {entry.name}
            </Text>
          </Box>
          {beside.length > 1 && (
            <>
              {panel.width > 520 &&
                tool(t('Previous item'), <KgxIcon name="chevron-left" size={14} />, () => step(-1))}
              {panel.width > 520 &&
                tool(t('Next item'), <KgxIcon name="chevron-right" size={14} />, () => step(1))}
              {tool(
                t('Toggle Index Sheet'),
                <KgxIcon name="layout-grid" size={14} />,
                () => setIndexSheet(!indexSheet),
                indexSheet,
              )}
            </>
          )}
          {picture &&
            tool(localize('Rotate Left'), <KgxIcon icon={rotate} size={15} />, rotateLeft)}
          <ShareButton entry={entry} media={media} />
          <Button size="sm" onClick={() => onOpen(entry)}>
            {app
              ? t('Open {name}', { name: entry.name })
              : opener === undefined || panel.width < 490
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
              margin: insets(0, 5, 5, 5),
              padding: insets(inset),
              overflow: 'hidden',
            },
            corners: corners(13),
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
                      <FileThumbnail
                        fileBytes={item.size}
                        id={item.id}
                        name={item.name}
                        bridge={media}
                        size={74}
                      />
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
              key={entry.id}
              media={media}
              entry={entry}
              loaded={loaded}
              meta={trouble || meta || t('There is no preview of this file.')}
              room={room}
              pdfPage={pdfPage}
              onPdfPage={setPdfPage}
              angle={angle}
              onSize={measure}
            />
          ) : (
            <KgxSpinner size={20} />
          )}
        </Box>
      </Box>
    </Box>
  );
}
