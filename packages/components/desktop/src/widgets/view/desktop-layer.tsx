/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { corners, px, rgba, SolidMaterial } from '@kgx/ir';
import { spaceOn, windowsOn, type Rect, type Screen } from '@kgx/spaces';
import { Box, useKgxUi } from '@kgx/ui';
import { usePort, useShell, useShellSelector } from '../../view/context.js';
import {
  gridSpecForScreen,
  resolveMagneticDrop,
  widgetRectOnGrid,
  type GridPlacement,
} from '../core/grid.js';
import type { DesktopWidgetInstance } from '../core/store.js';
import { WIDGET_CORNER_RADIUS } from '../sdk/types.js';
import { resolveWidgetRenderingMode, WidgetCard, widgetDataOf } from './card.js';
import { WidgetConfigPopover } from './config-popover.js';

interface DragState {
  readonly instanceId: string;
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly originX: number;
  readonly originY: number;
  readonly dx: number;
  readonly dy: number;
  readonly moved: boolean;
  readonly previewRect: Rect | null;
  readonly relocated: readonly GridPlacement[];
}

/**
 * Translucent white rounded magnetic snap outline shown while dragging any widget on the desktop.
 */
export function WidgetSnapOutline({ rect }: { readonly rect: Rect }): React.ReactElement {
  return (
    <Box
      ariaHidden
      dataKind="widget-snap-guide"
      motion={{
        initial: { opacity: 0, scale: 0.97 },
        animate: { opacity: 1, scale: 1 },
        durationMs: 130,
        ease: 'easeOut',
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(rect.x), top: px(rect.y) },
          width: px(rect.width),
          height: px(rect.height),
          zIndex: 2,
        },
        corners: corners(WIDGET_CORNER_RADIUS, 'superellipse', 1.4),
        material: new SolidMaterial(rgba(255, 255, 255, 0.14)),
        border: { width: 2, style: 'solid', color: rgba(255, 255, 255, 0.72) },
        pointerEvents: 'none',
      }}
    />
  );
}

/**
 * Desktop surface widget layer rendering above the wallpaper (`zIndex: 0`) and below normal
 * application windows (`zIndex >= 2`), with magnetic grid snapping, collision reflow, monochrome
 * desktop dimming, and in-place configuration popovers.
 */
export const DesktopWidgetLayer = React.memo(function DesktopWidgetLayer({
  screen,
  externalPreview,
}: {
  readonly screen: Screen;
  /** Optional snap outline injected while dragging a widget out of the Edit Widgets gallery. */
  readonly externalPreview?: Rect | null;
}): React.ReactElement | null {
  const shell = useShell();
  const widgetsPort = shell.ports.widgets;
  const battery = usePort(shell.ports.battery);
  const { viewport } = useKgxUi();

  const slice = useShellSelector(
    ({ desktop, wishes, view, widgetGallery, asking }) => {
      const activeSpace = spaceOn(desktop, screen.id);
      const visibleWindows = activeSpace
        ? windowsOn(desktop, screen.id, activeSpace.id).filter((w) => !w.minimized)
        : [];
      const focusedWindow = desktop.focused !== null ? desktop.windows[desktop.focused] : undefined;
      return {
        view,
        dark: wishes.dark,
        wallpaper: wishes.wallpaper,
        widgetWishes: wishes.widgets,
        clear: wishes.icons === 'clear',
        editMode: widgetGallery !== null,
        bare: desktop.bare,
        isFullSpace: activeSpace?.kind === 'full',
        locked: asking === 'lock',
        hasVisibleWindows: visibleWindows.length > 0,
        desktopFocused: desktop.bare || focusedWindow === undefined || focusedWindow.minimized,
      };
    },
    (a, b) =>
      a.view === b.view &&
      a.dark === b.dark &&
      a.wallpaper === b.wallpaper &&
      a.widgetWishes === b.widgetWishes &&
      a.clear === b.clear &&
      a.editMode === b.editMode &&
      a.bare === b.bare &&
      a.isFullSpace === b.isFullSpace &&
      a.locked === b.locked &&
      a.hasVisibleWindows === b.hasVisibleWindows &&
      a.desktopFocused === b.desktopFocused,
  );

  // Resource throttling: pause background timelines when low-power, locked, full-screen, or hidden.
  React.useEffect(() => {
    if (!widgetsPort) return;
    widgetsPort.setThrottled('low-power', battery.lowPower === true);
    widgetsPort.setThrottled('locked', slice.locked);
    widgetsPort.setThrottled('fullscreen', slice.isFullSpace);
  }, [widgetsPort, battery.lowPower, slice.locked, slice.isFullSpace]);

  React.useEffect(() => {
    if (!widgetsPort || typeof document === 'undefined') return undefined;
    const syncVis = (): void => widgetsPort.setThrottled('hidden', document.hidden);
    syncVis();
    document.addEventListener('visibilitychange', syncVis);
    return () => document.removeEventListener('visibilitychange', syncVis);
  }, [widgetsPort]);

  const widgetState = React.useSyncExternalStore(
    widgetsPort?.subscribe ?? (() => () => undefined),
    widgetsPort?.state ?? (() => null),
    widgetsPort?.state ?? (() => null),
  );

  const [drag, setDrag] = React.useState<DragState | null>(null);
  const [configuringId, setConfiguringId] = React.useState<string | null>(null);
  const [removingIds, setRemovingIds] = React.useState<ReadonlySet<string>>(new Set());

  const openApp = React.useCallback(
    (appId: string, uri?: string) => {
      if (uri) shell.openWith(appId, [uri]);
      else shell.open(appId);
    },
    [shell],
  );

  const removeAnimated = React.useCallback(
    (instanceId: string) => {
      if (!widgetsPort) return;
      if (configuringId === instanceId) setConfiguringId(null);
      if (viewport.reducedMotion) {
        widgetsPort.removeWidget(instanceId);
        return;
      }
      setRemovingIds((prev) => new Set([...prev, instanceId]));
      setTimeout(() => {
        widgetsPort.removeWidget(instanceId);
        setRemovingIds((prev) => {
          const next = new Set(prev);
          next.delete(instanceId);
          return next;
        });
      }, 180);
    },
    [widgetsPort, configuringId, viewport.reducedMotion],
  );

  if (!widgetsPort || !widgetState) return null;
  if (slice.view !== 'desk' || slice.isFullSpace) return null;
  if (!slice.widgetWishes.showOnDesktop) return null;
  if (
    !slice.widgetWishes.showInWindowedMode &&
    slice.hasVisibleWindows &&
    !slice.bare &&
    !slice.editMode
  ) {
    return null;
  }

  const spec = gridSpecForScreen(screen);
  const instances = widgetState.instances.filter(
    (i): i is DesktopWidgetInstance => i.surface === 'desktop' && i.screenId === screen.id,
  );
  const placements: GridPlacement[] = instances.map(({ instanceId, family, col, row }) => ({
    instanceId,
    family,
    col,
    row,
  }));
  const relocMap = new Map((drag?.relocated ?? []).map((r) => [r.instanceId, r]));

  const onWidgetDown = (
    inst: DesktopWidgetInstance,
    rect: Rect,
    event: HostSurfacePointerEvent,
  ): void => {
    if (event.button !== 0 || configuringId === inst.instanceId) return;
    setDrag({
      instanceId: inst.instanceId,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: rect.x,
      originY: rect.y,
      dx: 0,
      dy: 0,
      moved: false,
      previewRect: null,
      relocated: [],
    });
  };

  const onWidgetMove = (inst: DesktopWidgetInstance, event: HostSurfacePointerEvent): void => {
    if (!drag || drag.instanceId !== inst.instanceId || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;
    const moved = drag.moved || Math.hypot(dx, dy) > 6;
    if (!moved) return;
    if (!drag.moved) event.setPointerCapture();
    const x = drag.originX + dx;
    const y = drag.originY + dy;
    const snap = resolveMagneticDrop({
      spec,
      placed: placements,
      family: inst.family,
      x,
      y,
      excludeId: inst.instanceId,
    });
    setDrag({
      ...drag,
      dx,
      dy,
      moved: true,
      previewRect: snap.rect,
      relocated: snap.relocated,
    });
  };

  const onWidgetUp = (inst: DesktopWidgetInstance): void => {
    if (!drag || drag.instanceId !== inst.instanceId) return;
    const finished = drag;
    setDrag(null);
    if (!finished.moved) return;
    widgetsPort.moveDesktopWidget({
      instanceId: inst.instanceId,
      screen,
      x: finished.originX + finished.dx,
      y: finished.originY + finished.dy,
    });
  };

  const { frame } = screen;
  const activePreview = drag?.moved ? drag.previewRect : (externalPreview ?? null);

  return (
    <Box
      dataKind="desktop-widgets-layer"
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(frame.x), top: px(frame.y) },
          width: px(frame.width),
          height: px(frame.height),
          overflow: 'hidden',
          zIndex: 1,
        },
        pointerEvents: 'none',
      }}
    >
      {activePreview && <WidgetSnapOutline rect={activePreview} />}

      {instances.map((inst) => {
        const provider = widgetsPort.providerOf(inst.widgetId);
        if (!provider) return null;
        const relocated = relocMap.get(inst.instanceId);
        const slotCol = relocated ? relocated.col : inst.col;
        const slotRow = relocated ? relocated.row : inst.row;
        const rect = widgetRectOnGrid(spec, slotCol, slotRow, inst.family);
        const isDragging = drag?.instanceId === inst.instanceId && drag.moved;
        const left = isDragging ? drag.originX + drag.dx : rect.x;
        const top = isDragging ? drag.originY + drag.dy : rect.y;

        const renderingMode = resolveWidgetRenderingMode({
          style: slice.widgetWishes.style,
          surface: 'desktop',
          desktopFocused: slice.desktopFocused,
          editMode: slice.editMode,
          prefersFullColor: provider.manifest.prefersFullColor,
        });

        const isConfigOpen = configuringId === inst.instanceId;
        const popoverLeft =
          left + rect.width + 312 <= frame.width
            ? left + rect.width + 12
            : Math.max(12, left - 308);
        const popoverTop = Math.max(screen.insets.top + 8, Math.min(top, frame.height - 280));

        return (
          <React.Fragment key={inst.instanceId}>
            <Box
              onPointerDownEvent={(e) => onWidgetDown(inst, rect, e)}
              onPointerMoveEvent={(e) => onWidgetMove(inst, e)}
              onPointerUpEvent={() => onWidgetUp(inst)}
              onPointerCancel={() => setDrag(null)}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(left), top: px(top) },
                  zIndex: isDragging ? 30 : isConfigOpen ? 20 : 5,
                },
                pointerEvents: 'auto',
                cursor: isDragging ? 'grab' : 'default',
              }}
            >
              <WidgetCard
                port={widgetsPort}
                provider={provider}
                instanceId={inst.instanceId}
                family={inst.family}
                surface="desktop"
                config={inst.config}
                data={widgetDataOf(widgetsPort, provider, inst)}
                width={rect.width}
                height={rect.height}
                renderingMode={renderingMode}
                clear={slice.clear}
                wallpaper={slice.wallpaper}
                dark={slice.dark}
                editMode={slice.editMode}
                dragging={isDragging}
                removing={removingIds.has(inst.instanceId)}
                onOpenApp={openApp}
                onEditConfig={() => setConfiguringId(inst.instanceId)}
                onResize={(family) => widgetsPort.resizeWidget(inst.instanceId, family, screen)}
                onRemove={() => removeAnimated(inst.instanceId)}
                onMoveSurface={() => widgetsPort.moveToNotificationCenter(inst.instanceId, 0)}
                surfaceMoveLabel="Move to Notification Center"
              />
            </Box>

            {isConfigOpen && (
              <Box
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
                  port={widgetsPort}
                  manifest={provider.manifest}
                  instanceId={inst.instanceId}
                  config={inst.config}
                  onClose={() => setConfiguringId(null)}
                />
              </Box>
            )}
          </React.Fragment>
        );
      })}
    </Box>
  );
});
