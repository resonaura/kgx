/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import { insets, px } from '@kgx/ir';
import type { Rect } from '@kgx/spaces';
import { Box, useSystemDialogPortal } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { WidgetCoveredContext, WindowVisibleContext } from '../../view/occlusion.js';
import type { DesktopWidgetInstance, WidgetsPort } from '../core/store.js';
import type { WidgetFamily, WidgetProvider, WidgetRenderingMode } from '../sdk/types.js';
import { WidgetCard } from './card.js';
import { WidgetConfigPopover } from './config-popover.js';

export interface DesktopWidgetSlotProps {
  readonly port: WidgetsPort;
  readonly provider: WidgetProvider;
  readonly inst: DesktopWidgetInstance;
  readonly rect: Rect;
  readonly frame: Rect;
  readonly insetsTop: number;
  readonly renderingMode: WidgetRenderingMode;
  readonly clear: boolean;
  readonly wallpaper: string;
  readonly dark: boolean;
  readonly editMode: boolean;
  readonly isDragging: boolean;
  readonly isConfigOpen: boolean;
  readonly occluded?: boolean;
  readonly covered?: boolean;
  readonly removing: boolean;
  readonly data: unknown;
  readonly layerRef: (handle: HostMotionLayerHandle | null) => void;
  readonly onDown: (inst: DesktopWidgetInstance, rect: Rect, e: HostSurfacePointerEvent) => void;
  readonly onMove: (inst: DesktopWidgetInstance, e: HostSurfacePointerEvent) => void;
  readonly onUp: (inst: DesktopWidgetInstance) => void;
  readonly onCancel: () => void;
  readonly onOpenApp: (appId: string, uri?: string) => void;
  readonly onEditConfig: (id: string) => void;
  readonly onCloseConfig: () => void;
  readonly onResize: (id: string, family: WidgetFamily) => void;
  readonly onRemove: (id: string) => void;
  readonly onMoveSurface: (id: string) => void;
}

/**
 * Memoized desktop widget slot with imperative drag motion layer so dragging or updating one
 * widget never triggers React renders on unaffected sibling widgets.
 */
export const DesktopWidgetSlot = React.memo(function DesktopWidgetSlot({
  port,
  provider,
  inst,
  rect,
  frame,
  insetsTop,
  renderingMode,
  clear,
  wallpaper,
  dark,
  editMode,
  isDragging,
  isConfigOpen,
  occluded = false,
  covered = false,
  removing,
  data,
  layerRef,
  onDown,
  onMove,
  onUp,
  onCancel,
  onOpenApp,
  onEditConfig,
  onCloseConfig,
  onResize,
  onRemove,
  onMoveSurface,
}: DesktopWidgetSlotProps): React.ReactElement {
  const t = useTranslation();
  const { instanceId } = inst;
  const handleDown = React.useCallback(
    (e: HostSurfacePointerEvent) => onDown(inst, rect, e),
    [onDown, inst, rect],
  );
  const handleMove = React.useCallback(
    (e: HostSurfacePointerEvent) => onMove(inst, e),
    [onMove, inst],
  );
  const handleUp = React.useCallback(() => onUp(inst), [onUp, inst]);
  const handleEdit = React.useCallback(() => onEditConfig(instanceId), [onEditConfig, instanceId]);
  const handleResize = React.useCallback(
    (family: WidgetFamily) => onResize(instanceId, family),
    [onResize, instanceId],
  );
  const handleRemove = React.useCallback(() => onRemove(instanceId), [onRemove, instanceId]);
  const handleMoveSurface = React.useCallback(
    () => onMoveSurface(instanceId),
    [onMoveSurface, instanceId],
  );

  const popoverLeft =
    rect.x + rect.width + 312 <= frame.width
      ? rect.x + rect.width + 12
      : Math.max(12, rect.x - 308);
  const popoverTop = Math.max(insetsTop + 8, Math.min(rect.y, frame.height - 280));

  const panel = isConfigOpen ? (
    <>
      <Box
        ariaHidden
        onPress={onCloseConfig}
        style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'auto' }}
      />
      <Box
        dataKind="desktop-widget-settings"
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(popoverLeft), top: px(popoverTop) },
            zIndex: 50,
          },
          pointerEvents: 'auto',
        }}
      >
        <WidgetConfigPopover
          port={port}
          manifest={provider.manifest}
          instanceId={instanceId}
          config={inst.config}
          onClose={onCloseConfig}
        />
      </Box>
    </>
  ) : null;
  const hosted = useSystemDialogPortal(
    isConfigOpen
      ? {
          id: `widget-settings-${instanceId}`,
          kind: 'modal',
          dismissible: true,
          onClose: onCloseConfig,
          render: () => panel,
        }
      : null,
  );

  return (
    <>
      <Box
        hidden={occluded}
        motionLayer={{ x: 0, y: 0 }}
        motionLayerRef={layerRef}
        onPointerDownEvent={handleDown}
        onPointerMoveEvent={handleMove}
        onPointerUpEvent={handleUp}
        onPointerCancel={onCancel}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(rect.x), top: px(rect.y) },
            width: px(rect.width),
            height: px(rect.height),
            zIndex: isDragging ? 30 : isConfigOpen ? 20 : 5,
          },
          pointerEvents: occluded ? 'none' : 'auto',
          cursor: isDragging ? 'grab' : 'default',
        }}
      >
        <WindowVisibleContext.Provider value={!occluded}>
          <WidgetCoveredContext.Provider value={covered}>
            <WidgetCard
              port={port}
              provider={provider}
              instanceId={instanceId}
              family={inst.family}
              surface="desktop"
              config={inst.config}
              data={data}
              width={rect.width}
              height={rect.height}
              renderingMode={renderingMode}
              clear={clear}
              wallpaper={wallpaper}
              dark={dark}
              editMode={editMode}
              dragging={isDragging}
              removing={removing}
              onOpenApp={onOpenApp}
              onEditConfig={handleEdit}
              onResize={handleResize}
              onRemove={handleRemove}
              onMoveSurface={handleMoveSurface}
              surfaceMoveLabel={t('Move to Notification Center')}
            />
          </WidgetCoveredContext.Provider>
        </WindowVisibleContext.Provider>
      </Box>

      {!hosted && isConfigOpen && panel}
    </>
  );
});
