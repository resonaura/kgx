/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Pressable, Row, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { Strip } from '../../media/strip.js';
import { FileThumbnail, PdfPageThumb } from '../../media/thumbnails.js';
import { effectivePageSize, type PdfPageModel } from '../pdf/types.js';
import type { PartProps } from './parts.js';

const TILE = { width: 172, height: 216 } as const;
const GAP = 18;
/** Every page has the same room, whichever way it lies. */
const sheetWidth = (page: PdfPageModel): number => {
  const { width, height } = effectivePageSize(page);
  return Math.round(Math.min(148, (164 * width) / height));
};

/** All the PDF pages or folder media items. */
export function ContactSheet({ session, state }: PartProps): React.ReactElement {
  const t = useTranslation();
  const [width, setWidth] = React.useState(640);
  const pages = state.kind === 'pdf' ? state.pdf?.pages : undefined;
  const count = pages?.length ?? state.siblings.length;
  const across = Math.max(1, Math.floor((width - GAP) / (TILE.width + GAP)));
  const heights = React.useMemo(
    () => Array.from({ length: Math.ceil(count / across) }, () => TILE.height + GAP),
    [count, across],
  );
  const tile = (index: number): React.ReactNode => {
    const page = pages?.[index];
    if (page) {
      const active = index === state.pageIndex;
      return (
        <Pressable
          ariaLabel={t('Open Page {page}', { page: index + 1 })}
          onActivate={() => session.goPage(index)}
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: px(8),
              width: px(TILE.width),
              height: px(TILE.height),
              padding: insets(10),
            },
            corners: corners(12, 'round'),
            material: new SolidMaterial(
              active ? colorToken('selectionHighlight') : rgba(255, 255, 255, 0.04),
            ),
            border: {
              width: active ? 2 : 1,
              style: 'solid',
              color: active ? colorToken('accent') : colorToken('separator'),
            },
          }}
        >
          <PdfPageThumb page={page} width={sheetWidth(page)} />
          <Text size={12} weight={600}>
            {t('Page {page}', { page: index + 1 })}
          </Text>
        </Pressable>
      );
    }
    const entry = pages ? undefined : state.siblings[index];
    if (!entry) return null;
    const active = entry.id === state.activeId;
    return (
      <Pressable
        ariaLabel={t('Open {name}', { name: entry.name })}
        onActivate={() => {
          session.set({ contactSheet: false });
          void session.openEntry(entry, state.siblings);
        }}
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            gap: px(8),
            padding: insets(10),
            justifyContent: 'center',
            width: px(TILE.width),
            height: px(TILE.height),
          },
          corners: corners(12, 'round'),
          material: new SolidMaterial(
            active ? colorToken('selectionHighlight') : rgba(255, 255, 255, 0.04),
          ),
          border: {
            width: active ? 2 : 1,
            style: 'solid',
            color: active ? colorToken('accent') : colorToken('separator'),
          },
        }}
      >
        <FileThumbnail
          fileBytes={entry.size}
          id={entry.id}
          name={entry.name}
          bridge={session.currentBridge}
          size={136}
          revision={active ? state.revision : 0}
        />
        <Text
          size={12}
          weight={500}
          style={{ layout: { maxWidth: px(144) }, typography: { truncate: true } }}
        >
          {entry.name}
        </Text>
      </Pressable>
    );
  };
  return (
    <Box
      onLayout={(size) => setWidth(size.width)}
      style={{ layout: { display: 'flex', flexGrow: 1, minWidth: px(0), minHeight: px(0) } }}
    >
      <Strip ariaLabel={t('Contact Sheet')} heights={heights} padding={GAP}>
        {(row) => (
          <Row gapPx={GAP} align="start" justify="center">
            {Array.from({ length: across }, (_, column) => (
              <Box key={column} style={{ layout: { width: px(TILE.width) } }}>
                {tile(row * across + column)}
              </Box>
            ))}
          </Row>
        )}
      </Strip>
    </Box>
  );
}
