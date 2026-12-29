/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, KgxIcon, Pressable, ScrollView, Row, Stack, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { NotesTab } from '../inspect/notes.js';
import { ViewerPill, ViewerTool } from '../tool.js';
import type { SidebarMode } from '../types.js';
import { Contents } from './contents.js';
import { FileStrip } from './files.js';
import { PageStrip } from './pages.js';
import type { PartProps } from './parts.js';
import { FrameStrip } from './frames.js';
import { Results } from './results.js';

const MODES: readonly (readonly [SidebarMode, icon: string, name: string])[] = [
  ['thumbnails', 'layout-grid', 'Thumbnails'],
  ['contents', 'list', 'Table of Contents'],
  ['notes', 'highlighter', 'Highlights and Notes'],
];

/** The folders, and under them the files of one or what there is to a document. */
export function ViewerSidebar({ session, state }: PartProps): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const folders = session.currentBridge.folders?.() ?? [];
  const document = (): React.ReactElement => {
    if (state.pdfSearchQuery.trim() !== '') return <Results session={session} state={state} />;
    if (state.sidebarMode === 'contents') return <Contents session={session} state={state} />;
    if (state.sidebarMode === 'notes')
      return (
        <ScrollView
          ariaLabel={t('Highlights and Notes')}
          shadowSizePx={0}
          style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
        >
          <Box style={{ layout: { padding: insets(8, 10) } }}>
            <NotesTab session={session} state={state} />
          </Box>
        </ScrollView>
      );
    return <PageStrip session={session} state={state} />;
  };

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

      {(state.bitmap?.among?.length ?? 0) > 1 ? (
        <FrameStrip session={session} state={state} />
      ) : state.pdf ? (
        <>
          <Row justify="center" style={{ layout: { padding: insets(8, 0, 2, 0), flexShrink: 0 } }}>
            <ViewerPill>
              {MODES.map(([mode, icon, name]) => (
                <ViewerTool
                  key={mode}
                  label={name}
                  icon={icon}
                  on={state.sidebarMode === mode && state.pdfSearchQuery.trim() === ''}
                  onPress={() =>
                    session.set({ sidebarMode: mode, pdfSearchQuery: '', pdfMatches: [] })
                  }
                />
              ))}
            </ViewerPill>
          </Row>
          {document()}
        </>
      ) : (
        <FileStrip session={session} state={state} />
      )}
    </Stack>
  );
}
