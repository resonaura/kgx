/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  Pressable,
  Row,
  Text,
  type MenuEntry,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import type { ViewerSession, ViewerState } from './session.js';
import { Marker } from './markup/marker.js';
import { ViewerPill, ViewerTool } from './tool.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

export const HEADER = 52;

function ExportMenu({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}) {
  const t = useTranslation();
  const [open, setOpen] = React.useState(false);
  const items: readonly MenuEntry[] = [
    {
      label: t('Save to Files'),
      shortcut: '⌘S',
      disabled: !state.dirty,
      onSelect: () => void session.save(),
    },
    { label: t('Export to Computer…'), onSelect: () => void session.exportDocument() },
    'separator',
    {
      label: t('Open From Computer…'),
      shortcut: '⌘O',
      onSelect: () => void session.importLocalFiles(),
    },
    ...(state.dirty
      ? [
          'separator' as const,
          { label: t('Revert to Original'), onSelect: () => session.revertOriginal() },
        ]
      : []),
  ];
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={items}
      aria-label={t('Export and file actions')}
      trigger={
        <ViewerTool
          label={t('Share & Export')}
          icon="share"
          on={open}
          onPress={() => setOpen(!open)}
        />
      }
    />
  );
}

export function ViewerToolbar({
  session,
  state,
  buttons,
  aside,
  width,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
  readonly buttons: React.ReactNode;
  /** The sidebar is there, with the buttons of the window in it. */
  readonly aside: boolean;
  /** The room it has. What does not fit is in the menus. */
  readonly width: number;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const isImage = state.kind === 'image';
  const isPdf = state.kind === 'pdf';
  const isVideo = state.kind === 'video';
  const zoomFits = !isVideo && width >= 560;
  const historyFits = !isVideo && width >= 660;
  const subtitle =
    isPdf && state.pdf
      ? t('Page {number} of {count}', {
          number: state.pageIndex + 1,
          count: state.pdf.pages.length,
        })
      : isImage && state.bitmap
        ? `${(state.bitmap.whole ?? state.bitmap).width}×${(state.bitmap.whole ?? state.bitmap).height}${state.zoom === 0 ? ` · ${t('Fit')}` : ` · ${Math.round(state.zoom * 100)}%`}`
        : isVideo
          ? state.clip
            ? `${state.clip.width}×${state.clip.height}`
            : t('Movie')
          : '';

  return (
    <Row
      role="toolbar"
      ariaLabel={t('Viewer toolbar')}
      gapPx={8}
      align="center"
      style={{
        layout: {
          height: px(HEADER),
          padding: insets(0, 12, 0, aside ? 12 : WINDOW_LIGHTS_INSET),
          flexShrink: 0,
        },
        border: {
          width: 0,
          style: 'solid',
          color: transparentColor,
          sides: { bottom: { width: 1, color: colorToken('separator') } },
        },
      }}
    >
      {!aside && buttons}
      {!aside && (
        <ViewerPill>
          <ViewerTool
            label={t('Show Thumbnails')}
            icon="panel-left"
            onPress={() => session.set({ sidebar: true })}
          />
          <ViewerTool
            label={t('Contact Sheet')}
            icon="layout-grid"
            on={state.contactSheet}
            onPress={() => session.set({ contactSheet: !state.contactSheet })}
          />
        </ViewerPill>
      )}

      <Box style={{ layout: { minWidth: px(0), flexGrow: 1, flexShrink: 1 } }}>
        <Row gapPx={6} align="center">
          <Text size={14} weight={600} style={{ typography: { truncate: true } }}>
            {state.name}
          </Text>
          {state.dirty && (
            <Box
              style={{
                layout: { padding: insets(1, 6), flexShrink: 0 },
                corners: corners(99, 'round'),
                material: new SolidMaterial(colorToken('accent', 0.18)),
              }}
            >
              <Text size={10} weight={600} tone="accent">
                {t('Edited')}
              </Text>
            </Box>
          )}
        </Row>
        {localize(subtitle) && (
          <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
            {localize(subtitle)}
          </Text>
        )}
      </Box>

      {zoomFits && (
        <ViewerPill>
          <ViewerTool label={t('Zoom Out')} icon="minus" onPress={() => session.stepZoom(-1)} />
          <Pressable
            ariaLabel={t('Toggle Fit and Actual Size')}
            onActivate={() => session.stepZoom(state.zoom === 0 ? 0 : 'fit')}
            style={{
              layout: {
                padding: insets(0, 6),
                height: px(28),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: px(44),
              },
              corners: corners(10, 'round'),
              material: new SolidMaterial(transparentColor),
            }}
          >
            <Text size={11} weight={600} mono>
              {state.zoom === 0 ? t('Fit') : `${Math.round(state.zoom * 100)}%`}
            </Text>
          </Pressable>
          <ViewerTool label={t('Zoom In')} icon="plus" onPress={() => session.stepZoom(1)} />
        </ViewerPill>
      )}

      {(isImage || isPdf) && (
        <ViewerPill>
          <ViewerTool
            label={t('Rotate Left')}
            icon="rotate-left"
            onPress={() => session.rotate(-90)}
          />
          {isImage && (
            <ViewerTool
              label={t('Compare Original')}
              icon="eye"
              on={state.comparing}
              onPress={() =>
                session.set({ comparing: !state.comparing, cropping: false, markupOpen: false })
              }
            />
          )}
          {isImage && (
            <ViewerTool
              label={t('Filters & Film Grain')}
              icon="sparkles"
              on={state.inspector && state.inspectorTab === 'filters'}
              onPress={() => session.toggleInspector('filters')}
            />
          )}
          {isImage && (
            <ViewerTool
              label={t('Adjust Color')}
              icon="sliders"
              on={state.inspector && state.inspectorTab === 'adjust'}
              onPress={() => session.toggleInspector('adjust')}
            />
          )}
          {isPdf && (
            <ViewerTool
              label={t('Find in PDF')}
              icon="search"
              on={state.pdfSearchOpen}
              onPress={() => session.set({ pdfSearchOpen: !state.pdfSearchOpen })}
            />
          )}
          <ViewerTool
            label={t('Markup')}
            icon="pencil"
            on={state.markupOpen}
            onPress={() =>
              session.set({
                markupOpen: !state.markupOpen,
                comparing: false,
                cropping: false,
                pick: null,
              })
            }
          />
        </ViewerPill>
      )}

      {isPdf && width >= 480 && <Marker session={session} state={state} />}

      {isVideo && (
        <ViewerPill>
          <ViewerTool
            label={t('Film Grade & Grain')}
            icon="sparkles"
            on={state.inspector && state.inspectorTab === 'filters'}
            onPress={() => session.toggleInspector('filters')}
          />
        </ViewerPill>
      )}

      {historyFits && (
        <ViewerPill>
          <ViewerTool
            label={t('Undo')}
            icon="undo"
            disabled={!state.canUndo}
            onPress={() => session.undo()}
          />
          <ViewerTool
            label={t('Redo')}
            icon="redo"
            disabled={!state.canRedo}
            onPress={() => session.redo()}
          />
        </ViewerPill>
      )}

      <ViewerPill>
        <ViewerTool
          label={t('Save')}
          icon="save"
          disabled={!state.dirty}
          onPress={() => void session.save()}
        />
        <ExportMenu session={session} state={state} />
        <ViewerTool
          label={t('Toggle Inspector')}
          icon="info"
          on={state.inspector && state.inspectorTab === 'info'}
          onPress={() => session.toggleInspector('info')}
        />
      </ViewerPill>
    </Row>
  );
}
