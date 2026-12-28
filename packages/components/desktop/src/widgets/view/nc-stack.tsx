/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { NOTIFICATION_WIDTH } from '@kgx/shell';
import { screenById } from '@kgx/spaces';
import { Box, Button, KgxIcon, Row, Stack, Text } from '@kgx/ui';
import { useShell, useShellSelector } from '../../view/context.js';
import { packNotificationCenterRows } from '../core/grid.js';
import type { NotificationWidgetInstance } from '../core/store.js';
import { WidgetCard, widgetDataOf } from './card.js';
import { WidgetConfigPopover } from './config-popover.js';
import { useTranslation } from '../../locale/i18n.js';

const NC_GAP = 12;
const NC_SMALL_W = Math.floor((NOTIFICATION_WIDTH - NC_GAP) / 2); // 166px
const NOOP_SUB = (): (() => void) => () => undefined;
const READ_NULL = (): null => null;

interface NcDragState {
  readonly instanceId: string;
  readonly index: number;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly dx: number;
  readonly dy: number;
  readonly moved: boolean;
}

/**
 * Scrollable Notification Center right-sidebar widget stack supporting side-by-side Small pairs,
 * Medium & Large widgets, vertical drag-to-reorder, drag-out to Desktop, and Edit Widgets trigger.
 */
export const NotificationCenterWidgets = React.memo(function NotificationCenterWidgets({
  hideEditButton = false,
}: {
  readonly hideEditButton?: boolean;
} = {}): React.ReactElement | null {
  const t = useTranslation();
  const shell = useShell();
  const widgetsPort = shell.ports.widgets;

  const { dark, wallpaper, editMode, screen, clear } = useShellSelector(
    ({ desktop, wishes, widgetGallery }) => ({
      dark: wishes.dark,
      wallpaper: wishes.wallpaper,
      clear: wishes.icons === 'clear',
      editMode: widgetGallery !== null,
      screen: screenById(desktop, desktop.screen) ?? desktop.screens[0]!,
    }),
    (a, b) =>
      a.dark === b.dark &&
      a.wallpaper === b.wallpaper &&
      a.clear === b.clear &&
      a.editMode === b.editMode &&
      a.screen === b.screen,
  );

  const state = React.useSyncExternalStore(
    widgetsPort?.subscribe ?? NOOP_SUB,
    widgetsPort?.state ?? READ_NULL,
    widgetsPort?.state ?? READ_NULL,
  );

  const [drag, setDrag] = React.useState<NcDragState | null>(null);
  const [configuringId, setConfiguringId] = React.useState<string | null>(null);

  const openApp = React.useCallback(
    (appId: string, uri?: string) => {
      shell.set({ bar: null });
      if (uri) shell.openWith(appId, [uri]);
      else shell.open(appId);
    },
    [shell],
  );

  if (!widgetsPort || !state) return null;

  const ncInstances = state.instances
    .filter((i): i is NotificationWidgetInstance => i.surface === 'notificationCenter')
    .sort((a, b) => a.order - b.order);

  const rows = packNotificationCenterRows(ncInstances);
  const indexById = new Map(ncInstances.map((item, idx) => [item.instanceId, idx]));

  const onDown = (inst: NotificationWidgetInstance, event: HostSurfacePointerEvent): void => {
    if (event.button !== 0 || configuringId === inst.instanceId) return;
    setDrag({
      instanceId: inst.instanceId,
      index: indexById.get(inst.instanceId) ?? 0,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      moved: false,
    });
  };

  const onMove = (inst: NotificationWidgetInstance, event: HostSurfacePointerEvent): void => {
    if (!drag || drag.instanceId !== inst.instanceId || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const moved = drag.moved || Math.hypot(dx, dy) > 8;
    if (!moved) return;
    if (!drag.moved) event.setPointerCapture();
    setDrag({ ...drag, dx, dy, moved: true });
  };

  const onUp = (inst: NotificationWidgetInstance, event: HostSurfacePointerEvent): void => {
    if (!drag || drag.instanceId !== inst.instanceId) return;
    const finished = drag;
    setDrag(null);
    if (!finished.moved) return;

    // Dragging left out of the Notification Center drawer places the widget directly onto Desktop!
    if (finished.dx < -130) {
      widgetsPort.moveToDesktop({
        instanceId: inst.instanceId,
        screen,
        x: Math.max(24, event.clientX - screen.frame.x - 85),
        y: Math.max(screen.insets.top + 24, event.clientY - screen.frame.y - 85),
      });
      shell.set({ bar: null });
      return;
    }

    // Vertical drag reorders within the Notification Center stack.
    const rowStep = 140;
    const deltaSlots = Math.round(finished.dy / rowStep);
    if (deltaSlots !== 0) {
      widgetsPort.reorderNotificationCenter(inst.instanceId, finished.index + deltaSlots);
    }
  };

  const renderWidgetItem = (inst: NotificationWidgetInstance): React.ReactElement | null => {
    const provider = widgetsPort.providerOf(inst.widgetId);
    if (!provider) return null;
    const width = inst.family === 'small' ? NC_SMALL_W : NOTIFICATION_WIDTH;
    const height = inst.family === 'large' ? NOTIFICATION_WIDTH : NC_SMALL_W;
    const isDragging = drag?.instanceId === inst.instanceId && drag.moved;
    const isConfig = configuringId === inst.instanceId;

    return (
      <Box key={inst.instanceId} style={{ layout: { position: 'relative' } }}>
        <Box
          onPointerDownEvent={(e) => onDown(inst, e)}
          onPointerMoveEvent={(e) => onMove(inst, e)}
          onPointerUpEvent={(e) => onUp(inst, e)}
          onPointerCancel={() => setDrag(null)}
          style={{
            layout: { position: 'relative' },
            ...(isDragging
              ? { transform: { translateX: drag.dx, translateY: drag.dy }, opacity: 0.9 }
              : {}),
            cursor: isDragging ? 'grab' : 'default',
          }}
        >
          <WidgetCard
            port={widgetsPort}
            provider={provider}
            instanceId={inst.instanceId}
            family={inst.family}
            surface="notificationCenter"
            config={inst.config}
            data={widgetDataOf(widgetsPort, provider, inst)}
            width={width}
            height={height}
            renderingMode="fullColor"
            wallpaper={wallpaper}
            dark={dark}
            clear={clear}
            editMode={editMode}
            dragging={isDragging}
            onOpenApp={openApp}
            onEditConfig={() => setConfiguringId(inst.instanceId)}
            onResize={(family) => widgetsPort.resizeWidget(inst.instanceId, family, screen)}
            onRemove={() => {
              if (configuringId === inst.instanceId) setConfiguringId(null);
              widgetsPort.removeWidget(inst.instanceId);
            }}
            onMoveSurface={() => {
              widgetsPort.moveToDesktop({
                instanceId: inst.instanceId,
                screen,
                x: screen.insets.left + 24,
                y: screen.insets.top + 24,
              });
              shell.set({ bar: null });
            }}
            surfaceMoveLabel={t('Move to Desktop')}
          />
        </Box>
        {isConfig && (
          <Box style={{ layout: { margin: insets(8, 0, 4, 0) } }}>
            <WidgetConfigPopover
              port={widgetsPort}
              manifest={provider.manifest}
              instanceId={inst.instanceId}
              config={inst.config}
              onClose={() => setConfiguringId(null)}
            />
          </Box>
        )}
      </Box>
    );
  };

  return (
    <Stack
      dataKind="nc-widgets-stack"
      gapPx={NC_GAP}
      align="stretch"
      style={{ layout: { width: px(NOTIFICATION_WIDTH), flexShrink: 0 } }}
    >
      {rows.length > 0 && (
        <Stack gapPx={NC_GAP} align="stretch">
          {rows.map((row, rowIdx) =>
            row.kind === 'pair' ? (
              <Row key={`pair-${rowIdx}`} gapPx={NC_GAP} align="start">
                {row.items.map((item) => renderWidgetItem(item))}
              </Row>
            ) : (
              <Box key={row.item.instanceId}>{renderWidgetItem(row.item)}</Box>
            ),
          )}
        </Stack>
      )}

      {!hideEditButton && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              justifyContent: 'center',
              padding: insets(4, 0, 2, 0),
              width: pct(100),
            },
          }}
        >
          <Button
            size="sm"
            onClick={() => shell.set({ bar: null, widgetGallery: 'notificationCenter' })}
            style={{
              corners: corners(16, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('textPrimary', 0.1)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.2) },
            }}
          >
            <Row gapPx={6} align="center">
              <KgxIcon name="layout-grid" size={12} color={colorToken('textPrimary')} />
              <Text size={12} weight={600} tone="primary">
                {t('Edit Widgets')}
              </Text>
            </Row>
          </Button>
        </Box>
      )}
    </Stack>
  );
});
