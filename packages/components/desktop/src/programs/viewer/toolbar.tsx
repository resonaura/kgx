/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import {
  ActionMenu,
  Box,
  KgxIcon,
  Pressable,
  Row,
  Text,
  ToolbarGroup,
  useKgxUi,
  type KgxIconProps,
  type MenuEntry,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import type { ViewerSession, ViewerState } from './session.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

export const HEADER = 52;

export function ViewerTool({
  label,
  icon,
  on,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly icon: KgxIconProps['icon'];
  readonly on?: boolean;
  readonly disabled?: boolean;
  readonly onPress?: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  return (
    <Pressable
      ariaLabel={localize(label)}
      title={localize(label)}
      ariaPressed={on}
      disabled={disabled || !onPress}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(30),
          height: px(28),
          padding: insets(0),
          flexShrink: 0,
        },
        corners: corners(14, 'round'),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
        opacity: disabled || !onPress ? 0.35 : 1,
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <KgxIcon icon={icon} size={16} strokeWidth={1.85} />
    </Pressable>
  );
}

export function ViewerPill({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  const { theme, viewport } = useKgxUi();
  const material = React.useMemo(
    () =>
      viewport.reducedTransparency
        ? new SolidMaterial(colorToken('surfaceElevated'))
        : createGlassSurfaceMaterial(theme, { variant: 'field', refractionStrength: 6 }),
    [theme, viewport.reducedTransparency],
  );
  return (
    <ToolbarGroup
      heightPx={34}
      style={{ material, layout: { padding: insets(0, 3), gap: px(1), flexShrink: 0 } }}
    >
      {children}
    </ToolbarGroup>
  );
}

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

export function handleViewerKeys(
  session: ViewerSession,
  state: ViewerState,
  event: HostKeyEvent,
): boolean {
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (mod && key === 'z') {
    if (event.shiftKey) session.redo();
    else session.undo();
    return true;
  }
  if (mod && key === 's') {
    void session.save();
    return true;
  }
  if (mod && key === 'o') {
    void session.importLocalFiles();
    return true;
  }
  if (mod && key === 'f' && state.kind === 'pdf') {
    session.set({ pdfSearchOpen: !state.pdfSearchOpen });
    return true;
  }
  if (mod && key === 'i') {
    session.set({ inspector: !state.inspector, inspectorTab: 'info' });
    return true;
  }
  if (mod && (key === '=' || key === '+')) {
    session.stepZoom(1);
    return true;
  }
  if (mod && key === '-') {
    session.stepZoom(-1);
    return true;
  }
  if (mod && key === '0') {
    session.stepZoom(0);
    return true;
  }
  if (mod && key === '9') {
    session.stepZoom('fit');
    return true;
  }
  if (mod && key === 'l') {
    session.rotate(-90);
    return true;
  }
  if (mod && key === 'r') {
    session.rotate(90);
    return true;
  }
  if ((event.key === 'Backspace' || event.key === 'Delete') && state.selectedMarkupId) {
    session.deleteMarkup(state.selectedMarkupId);
    return true;
  }
  if (event.key === ' ' && state.kind === 'video') {
    session.set({ playing: !state.playing });
    return true;
  }
  if (event.key === 'ArrowLeft' && !mod) {
    if (state.kind === 'pdf') session.goPage(state.pageIndex - 1);
    else session.stepSibling(-1);
    return true;
  }
  if (event.key === 'ArrowRight' && !mod) {
    if (state.kind === 'pdf') session.goPage(state.pageIndex + 1);
    else session.stepSibling(1);
    return true;
  }
  if (event.key === 'Escape') {
    if (state.pdfSearchOpen)
      session.set({ pdfSearchOpen: false, pdfSearchQuery: '', pdfMatches: [] });
    else if (state.cropping) session.set({ cropping: false });
    else if (state.selectedMarkupId) session.set({ selectedMarkupId: null });
    else return false;
    return true;
  }
  return false;
}

export function ViewerToolbar({
  session,
  state,
  buttons,
  width,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
  readonly buttons: React.ReactNode;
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
          padding: insets(0, 12, 0, state.sidebar ? 12 : WINDOW_LIGHTS_INSET),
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
      {!state.sidebar && buttons}
      {!state.sidebar && (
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
                ...(!state.markupOpen ? { inspector: true, inspectorTab: 'markup' } : {}),
              })
            }
          />
        </ViewerPill>
      )}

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
          on={state.inspector}
          onPress={() => session.set({ inspector: !state.inspector })}
        />
      </ViewerPill>
    </Row>
  );
}
