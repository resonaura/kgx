/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  Box,
  CodeHighlight,
  FolderIcon,
  Image,
  ScrollView,
  Stack,
  Text,
  type FileEntry,
} from '@kgx/ui';
import { FileArt } from './art/paper.js';
import { VolumeIcon } from './art/volume.js';
import { PageItems } from '../editor/view/page.js';
import { Listen } from './listen.js';
import type { MediaBridge } from './types.js';
import { ViewerSession } from '../viewer/session.js';
import { ViewerStage } from '../viewer/stage/stage.js';
import type { Preview } from './preview.js';
import { QuickApp } from './quickview-app.js';
import { QuickPdfCanvas, QuickVideoPlayer } from './quickview-media.js';
import { useTranslation } from '../../locale/i18n.js';

function Cut(): React.ReactElement {
  const t = useTranslation();
  return (
    <Text size={11} tone="muted" style={{ layout: { padding: insets(12, 0, 0, 0) } }}>
      {t('Open the document to read the rest.')}
    </Text>
  );
}

/** What is in one entry, as large as the room allows. */
export function QuickViewBody({
  media,
  entry,
  loaded,
  meta,
  room,
  pdfPage,
  onPdfPage,
  angle,
  onSize,
}: {
  readonly media: MediaBridge;
  readonly entry: FileEntry;
  readonly loaded: Preview;
  readonly meta: string;
  readonly room: { readonly width: number; readonly height: number };
  readonly pdfPage: number;
  readonly onPdfPage: (index: number) => void;
  readonly angle: number;
  readonly onSize: (size: { width: number; height: number }) => void;
}): React.ReactElement {
  switch (loaded.kind) {
    case 'app':
      return <QuickApp entry={entry} narrow={room.width < 480} />;
    case 'image':
      return (
        <Image
          key={entry.id}
          src={loaded.src}
          alt={entry.name}
          objectFit="contain"
          onLoad={onSize}
          style={{
            layout:
              angle % 180
                ? { width: px(room.height), height: px(room.width), flexShrink: 0 }
                : { width: pct(100), height: pct(100) },
            transform: { rotateDeg: angle },
          }}
        />
      );
    case 'audio':
      return <Listen name={entry.name} source={loaded.source} media={media} width={room.width} />;
    case 'movie':
      return <QuickMovie entry={entry} path={loaded.path} media={media} />;
    case 'video':
      return (
        <QuickVideoPlayer clip={loaded.clip} bytes={loaded.bytes} name={entry.name} room={room} />
      );
    case 'pdf':
      return (
        <QuickPdfCanvas doc={loaded.doc} room={room} pageIndex={pdfPage} onPageChange={onPdfPage} />
      );
    case 'page':
      return (
        <ScrollView style={{ layout: { width: pct(100), height: pct(100) } }}>
          <Box style={{ layout: { display: 'flex', justifyContent: 'center', width: pct(100) } }}>
            <Stack
              gapPx={5}
              style={{
                layout: {
                  width: px(Math.min(680, room.width - 16)),
                  margin: insets(4, 0, 16, 0),
                  padding: insets(36, 44),
                  flexShrink: 0,
                },
                corners: corners(6, 'round'),
                material: new SolidMaterial(colorToken('surface')),
                shadows: [{ offsetX: 0, offsetY: 3, blurRadius: 14, color: rgba(0, 0, 0, 0.18) }],
              }}
            >
              <PageItems items={loaded.items} size={13} />
              {loaded.cut && <Cut />}
            </Stack>
          </Box>
        </ScrollView>
      );
    case 'code':
      return (
        <ScrollView style={{ layout: { width: pct(100), height: pct(100) } }}>
          <Box
            style={{
              layout: { padding: insets(10, 6), width: pct(100) },
              corners: corners(8, 'round'),
              material: new SolidMaterial(colorToken('surface')),
            }}
          >
            <CodeHighlight code={loaded.text} language={loaded.language} fontSize={12} />
            {loaded.cut && <Cut />}
          </Box>
        </ScrollView>
      );
    default:
      return (
        <Stack align="center" gapPx={10}>
          {loaded.kind === 'folder' ? (
            typeof entry.icon === 'function' ? (
              entry.icon(128)
            ) : entry.id === '/' || entry.id === 'volume' ? (
              <VolumeIcon design="system" size={128} />
            ) : (
              <FolderIcon size={128} filled />
            )
          ) : (
            <FileArt name={entry.name} size={112} />
          )}
          <Text size={17} weight={600}>
            {entry.name}
          </Text>
          <Text size={12} tone="secondary">
            {meta}
          </Text>
        </Stack>
      );
  }
}

function QuickMovie({
  media,
  path,
  entry,
}: {
  readonly media: MediaBridge;
  readonly path: string;
  readonly entry: FileEntry;
}) {
  const [session] = React.useState(() => {
    const viewer = new ViewerSession(media);
    viewer.set({
      activeId: entry.id,
      kind: 'video',
      moviePath: path,
      name: entry.name,
      playing: true,
      loading: false,
    });
    return viewer;
  });
  const frame = React.useSyncExternalStore(
    session.view.subscribe,
    session.view.state,
    session.view.state,
  );
  return <ViewerStage session={session} state={frame} />;
}
