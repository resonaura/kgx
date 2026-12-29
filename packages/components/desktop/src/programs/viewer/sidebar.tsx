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
import { Box, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { Strip } from '../media/strip.js';
import { FileThumbnail, PdfPageThumb } from '../media/thumbnails.js';
import { effectivePageSize, type PdfPageModel } from './pdf/types.js';
import type { ViewerSession, ViewerState } from './session.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

function MiniButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly icon: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      disabled={disabled}
      stopPropagation
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(22),
          height: px(20),
          padding: insets(0),
        },
        corners: corners(5, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.08)),
        opacity: disabled ? 0.3 : 1,
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <KgxIcon name={icon} size={11} />
    </Pressable>
  );
}

/** The height of a picture with its name in the sidebar. */
const ITEM = 152;

/** Left Liquid Glass sidebar showing live PDF page thumbnails or folder filmstrip + quick folders. */
export function ViewerSidebar({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const folders = session.currentBridge.folders?.() ?? [];
  const isPdf = state.kind === 'pdf' && state.pdf !== null;
  const pages = state.pdf?.pages;
  const pageHeights = React.useMemo(
    () =>
      (pages ?? []).map((page) => {
        const { width, height } = effectivePageSize(page);
        return Math.round((height * 118) / width) + 50;
      }),
    [pages],
  );
  const { length } = state.siblings;
  const itemHeights = React.useMemo(() => Array.from({ length }, () => ITEM), [length]);

  return (
    <Stack gapPx={0} style={{ layout: { width: pct(100), height: pct(100), minHeight: px(0) } }}>
      {folders.length > 0 && (
        <Box
          style={{
            layout: { padding: insets(4, 10, 8, 10), flexShrink: 0 },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { bottom: { width: 1, color: colorToken('separator') } },
            },
          }}
        >
          <Text
            size={10}
            weight={600}
            tone="muted"
            style={{ layout: { padding: insets(2, 6, 4, 6) } }}
          >
            {t('LIBRARY')}
          </Text>
          <Stack gapPx={2}>
            {folders.map((folder) => {
              const active = state.folder === folder.id;
              return (
                <Pressable
                  key={folder.id}
                  ariaLabel={localize(folder.label)}
                  ariaPressed={active}
                  onActivate={() => void session.openFolder(folder.id)}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      gap: px(7),
                      height: px(26),
                      padding: insets(0, 8),
                      width: pct(100),
                    },
                    corners: corners(7, 'round'),
                    material: new SolidMaterial(
                      active ? colorToken('selectionHighlight') : transparentColor,
                    ),
                    states: {
                      hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                    },
                  }}
                >
                  <KgxIcon name={folder.icon} size={13} color={colorToken('accent')} />
                  <Text
                    size={12}
                    weight={active ? 600 : 500}
                    style={{ typography: { truncate: true } }}
                  >
                    {localize(folder.label)}
                  </Text>
                </Pressable>
              );
            })}
          </Stack>
        </Box>
      )}

      {isPdf && state.pdf ? (
        <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
          <Row
            justify="between"
            align="center"
            style={{ layout: { padding: insets(8, 12, 4, 12), flexShrink: 0 } }}
          >
            <Text size={10} weight={600} tone="muted">
              {t('PAGES ({count})', { count: state.pdf.pages.length })}
            </Text>
            <MiniButton
              label={t('Insert blank page')}
              icon="plus"
              onPress={() => session.insertBlankPage()}
            />
          </Row>
          <Strip heights={pageHeights} shown={state.pageIndex}>
            {(index) => {
              const page = state.pdf?.pages[index];
              if (!page) return null;
              const active = index === state.pageIndex;
              return (
                <Box style={{ layout: { padding: insets(0, 12), position: 'relative' } }}>
                  <Pressable
                    ariaLabel={t('Page {page}', { page: index + 1 })}
                    ariaPressed={active}
                    onActivate={() => session.goPage(index)}
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'column',
                        alignItems: 'center',
                        gap: px(5),
                        padding: insets(6),
                        width: pct(100),
                      },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(
                        active ? colorToken('selectionHighlight') : transparentColor,
                      ),
                      border: {
                        width: active ? 1.5 : 0,
                        style: 'solid',
                        color: active ? colorToken('accent') : transparentColor,
                      },
                    }}
                  >
                    <PdfPageThumb page={page} width={118} />
                    <Row justify="between" align="center" style={{ layout: { width: px(118) } }}>
                      <Text
                        size={11}
                        weight={active ? 700 : 500}
                        tone={active ? 'primary' : 'secondary'}
                      >
                        {index + 1}
                      </Text>
                    </Row>
                  </Pressable>
                  {active && (
                    <Row
                      gapPx={3}
                      style={{
                        layout: { position: 'absolute', inset: { right: px(24), bottom: px(5) } },
                      }}
                    >
                      <MiniButton
                        label={t('Move page up')}
                        icon="arrow-up"
                        disabled={index === 0}
                        onPress={() => session.movePdfPage(index, -1)}
                      />
                      <MiniButton
                        label={t('Move page down')}
                        icon="arrow-down"
                        disabled={index === (state.pdf?.pages.length ?? 1) - 1}
                        onPress={() => session.movePdfPage(index, 1)}
                      />
                      <MiniButton
                        label={t('Delete page')}
                        icon="trash"
                        disabled={(state.pdf?.pages.length ?? 0) <= 1}
                        onPress={() => session.deletePdfPage(index)}
                      />
                    </Row>
                  )}
                </Box>
              );
            }}
          </Strip>
        </Stack>
      ) : (
        <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
          <Row
            justify="between"
            align="center"
            style={{ layout: { padding: insets(8, 12, 4, 12), flexShrink: 0 } }}
          >
            <Text size={10} weight={600} tone="muted">
              {t('ITEMS ({count})', { count: state.siblings.length })}
            </Text>
          </Row>
          <Strip
            heights={itemHeights}
            shown={state.siblings.findIndex((entry) => entry.id === state.activeId)}
          >
            {(index) => {
              const entry = state.siblings[index];
              if (!entry) return null;
              const active = entry.id === state.activeId;
              return (
                <Box style={{ layout: { padding: insets(0, 10) } }}>
                  <Pressable
                    ariaLabel={entry.name}
                    ariaPressed={active}
                    onActivate={() => void session.openEntry(entry, state.siblings)}
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: px(ITEM - 8),
                        gap: px(5),
                        padding: insets(6),
                        width: pct(100),
                      },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(
                        active ? colorToken('selectionHighlight') : transparentColor,
                      ),
                      border: {
                        width: active ? 1.5 : 0,
                        style: 'solid',
                        color: active ? colorToken('accent') : transparentColor,
                      },
                      states: {
                        hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                      },
                    }}
                  >
                    <FileThumbnail
                      id={entry.id}
                      name={entry.name}
                      bridge={session.currentBridge}
                      size={112}
                      revision={active ? state.revision : 0}
                    />
                    <Text
                      size={11}
                      weight={active ? 600 : 400}
                      tone={active ? 'primary' : 'secondary'}
                      style={{ layout: { maxWidth: px(136) }, typography: { truncate: true } }}
                    >
                      {entry.name}
                    </Text>
                  </Pressable>
                </Box>
              );
            }}
          </Strip>
        </Stack>
      )}
    </Stack>
  );
}

const TILE = { width: 172, height: 216 } as const;
const GAP = 18;
/** Every page has the same room, whichever way it lies. */
const sheetWidth = (page: PdfPageModel): number => {
  const { width, height } = effectivePageSize(page);
  return Math.round(Math.min(148, (164 * width) / height));
};

/** All the PDF pages or folder media items. */
export function ContactSheet({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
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
