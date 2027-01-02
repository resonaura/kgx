/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import { corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { spaceOn, windowsOn, type Rect, type Screen } from '@kgx/spaces';
import { Box, useKgxUi } from '@kgx/ui';
import { useShell, useShellSelector } from '../../view/context.js';
import { isCoveredBy } from '../../view/occlusion.js';
import {
  gridSpecForScreen,
  resolveMagneticDrop,
  widgetRectOnGrid,
  type GridPlacement,
} from '../core/grid.js';
import type { DesktopWidgetInstance } from '../core/store.js';
import { WIDGET_CORNER_RADIUS, type WidgetFamily } from '../sdk/types.js';
import { resolveWidgetRenderingMode, widgetDataOf } from './card.js';
import { DesktopWidgetSlot } from './slot.js';

const NOOP_SUB = (): (() => void) => () => undefined;
const READ_NULL = (): null => null;

interface DragSnapState {
  readonly instanceId: string;
  readonly moved: boolean;
  readonly previewRect: Rect | null;
  readonly relocated: readonly GridPlacement[];
}

interface ActiveDragRef {
  readonly instanceId: string;
  readonly pointerId: number;
  readonly startClientX: number;
  readonly startClientY: number;
  readonly originX: number;
  readonly originY: number;
  dx: number;
  dy: number;
  moved: boolean;
  col: number;
  row: number;
  relocKey: string;
}

/**
 * Translucent white rounded magnetic snap outline shown while dragging any widget on the desktop.
 */
export const WidgetSnapOutline = React.memo(function WidgetSnapOutline({
  rect,
}: {
  readonly rect: Rect;
}): React.ReactElement {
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
});

/**
 * Desktop surface widget layer rendering above the wallpaper (`zIndex: 0`) and below normal
 * application windows outside edit mode, with magnetic grid snapping, collision reflow, monochrome
 * desktop dimming, and in-place configuration popovers.
 */
export const DesktopWidgetLayer = React.memo(function DesktopWidgetLayer({
  screen,
  externalPreview,
  occluders,
  fullOccluders,
}: {
  readonly screen: Screen;
  /** Optional snap outline injected while dragging a widget out of the Edit Widgets gallery. */
  readonly externalPreview?: Rect | null;
  /** Opaque screen-coordinate rectangles from visible desktop windows for widget culling. */
  readonly occluders?: readonly Rect[];
  /** Resting window rectangles including frosted backdrop regions, for pausing 60 Hz motion. */
  readonly fullOccluders?: readonly Rect[];
}): React.ReactElement | null {
  const shell = useShell();
  const widgetsPort = shell.ports.widgets;
  const { viewport } = useKgxUi();

  const slice = useShellSelector(
    ({ desktop, wishes, view, widgetGallery, asking }) => {
      const activeSpace = spaceOn(desktop, screen.id);
      const needsWindowCheck = !wishes.widgets.showInWindowedMode;
      const needsFocusCheck = wishes.widgets.style === 'automatic';
      const hasVisibleWindows =
        needsWindowCheck && activeSpace
          ? windowsOn(desktop, screen.id, activeSpace.id).some((w) => !w.minimized)
          : false;
      const focusedWindow =
        needsFocusCheck && desktop.focused !== null ? desktop.windows[desktop.focused] : undefined;
      const attachedScreenIds = desktop.screens.map((s) => s.id);
      const isPrimary = desktop.screens[0]?.id === screen.id;
      return {
        view,
        showForView: view === 'desk' || (view === 'launchpad' && wishes.desk.appsView === 'apps'),
        dark: wishes.dark,
        wallpaper: wishes.wallpaper,
        widgetWishes: wishes.widgets,
        clear: wishes.icons === 'clear',
        editMode: widgetGallery === 'desktop' && desktop.screen === screen.id,
        bare: needsWindowCheck || needsFocusCheck ? desktop.bare : false,
        isFullSpace: activeSpace?.kind === 'full',
        locked: asking === 'lock',
        hasVisibleWindows,
        isPrimary,
        attachedScreenIds,
        desktopFocused: needsFocusCheck
          ? desktop.bare || focusedWindow === undefined || focusedWindow.minimized
          : true,
      };
    },
    (a, b) =>
      a.view === b.view &&
      a.showForView === b.showForView &&
      a.dark === b.dark &&
      a.wallpaper === b.wallpaper &&
      a.widgetWishes === b.widgetWishes &&
      a.clear === b.clear &&
      a.editMode === b.editMode &&
      a.bare === b.bare &&
      a.isFullSpace === b.isFullSpace &&
      a.locked === b.locked &&
      a.hasVisibleWindows === b.hasVisibleWindows &&
      a.isPrimary === b.isPrimary &&
      a.attachedScreenIds.length === b.attachedScreenIds.length &&
      a.attachedScreenIds.every((id, idx) => id === b.attachedScreenIds[idx]) &&
      a.desktopFocused === b.desktopFocused,
  );

  // Only pause widget timelines when desktop widgets are completely covered (locked / fullscreen).
  React.useEffect(() => {
    if (!widgetsPort) return;
    widgetsPort.setThrottled('low-power', false);
    widgetsPort.setThrottled('locked', slice.locked);
    widgetsPort.setThrottled('fullscreen', slice.isFullSpace);
  }, [widgetsPort, slice.locked, slice.isFullSpace]);

  React.useEffect(() => {
    if (
      !widgetsPort ||
      typeof document === 'undefined' ||
      typeof document.addEventListener !== 'function'
    ) {
      return undefined;
    }
    const syncVis = (): void => widgetsPort.setThrottled('hidden', document.hidden);
    syncVis();
    document.addEventListener('visibilitychange', syncVis);
    return () => document.removeEventListener('visibilitychange', syncVis);
  }, [widgetsPort]);

  const widgetState = React.useSyncExternalStore(
    widgetsPort?.subscribe ?? NOOP_SUB,
    widgetsPort?.state ?? READ_NULL,
    widgetsPort?.state ?? READ_NULL,
  );

  const [drag, setDrag] = React.useState<DragSnapState | null>(null);
  const dragRef = React.useRef<ActiveDragRef | null>(null);
  const layerHandles = React.useRef(new Map<string, HostMotionLayerHandle>());
  const layerRefs = React.useRef(new Map<string, (h: HostMotionLayerHandle | null) => void>());
  const layerRefFor = React.useCallback((id: string) => {
    let ref = layerRefs.current.get(id);
    if (!ref) {
      ref = (handle: HostMotionLayerHandle | null) => {
        if (handle) layerHandles.current.set(id, handle);
        else layerHandles.current.delete(id);
      };
      layerRefs.current.set(id, ref);
    }
    return ref;
  }, []);

  const [configuringId, setConfiguringId] = React.useState<string | null>(null);
  const [removingIds, setRemovingIds] = React.useState<ReadonlySet<string>>(new Set());

  const openApp = React.useCallback(
    (appId: string, uri?: string) => {
      if (uri) shell.openWith(appId, [uri]);
      else shell.open(appId);
    },
    [shell],
  );

  const closeConfig = React.useCallback(() => setConfiguringId(null), []);
  const resizeWidget = React.useCallback(
    (id: string, family: WidgetFamily) => widgetsPort?.resizeWidget(id, family, screen),
    [widgetsPort, screen],
  );
  const moveToNc = React.useCallback(
    (id: string) => widgetsPort?.moveToNotificationCenter(id, 0),
    [widgetsPort],
  );

  const removeAnimated = React.useCallback(
    (instanceId: string) => {
      if (!widgetsPort) return;
      setConfiguringId((prev) => (prev === instanceId ? null : prev));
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
    [widgetsPort, viewport.reducedMotion],
  );

  const spec = React.useMemo(() => gridSpecForScreen(screen), [screen]);
  const attachedScreens = React.useMemo(
    () => new Set(slice.attachedScreenIds),
    [slice.attachedScreenIds],
  );
  const instances = React.useMemo(
    () =>
      widgetState
        ? widgetState.instances.filter(
            (i): i is DesktopWidgetInstance =>
              i.surface === 'desktop' &&
              (i.screenId === screen.id || (slice.isPrimary && !attachedScreens.has(i.screenId))),
          )
        : [],
    [widgetState, screen.id, slice.isPrimary, attachedScreens],
  );
  React.useEffect(() => {
    if (configuringId && !instances.some((i) => i.instanceId === configuringId)) closeConfig();
    const live = new Set(instances.map((i) => i.instanceId));
    for (const id of layerRefs.current.keys()) if (!live.has(id)) layerRefs.current.delete(id);
  }, [instances, configuringId, closeConfig]);
  const placements = React.useMemo<readonly GridPlacement[]>(
    () => instances.map(({ instanceId, family, col, row }) => ({ instanceId, family, col, row })),
    [instances],
  );

  const dragCtx = React.useRef({ spec, placements, configuringId, screen, widgetsPort });
  dragCtx.current = { spec, placements, configuringId, screen, widgetsPort };

  const resetActiveDrag = React.useCallback(() => {
    const active = dragRef.current;
    if (active) {
      layerHandles.current.get(active.instanceId)?.set({ x: 0, y: 0 });
      dragRef.current = null;
    }
    setDrag(null);
  }, []);

  const onWidgetDown = React.useCallback(
    (inst: DesktopWidgetInstance, rect: Rect, event: HostSurfacePointerEvent): void => {
      if (event.button !== 0 || dragCtx.current.configuringId === inst.instanceId) return;
      dragRef.current = {
        instanceId: inst.instanceId,
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        originX: rect.x,
        originY: rect.y,
        dx: 0,
        dy: 0,
        moved: false,
        col: inst.col,
        row: inst.row,
        relocKey: '',
      };
    },
    [],
  );

  const onWidgetMove = React.useCallback(
    (inst: DesktopWidgetInstance, event: HostSurfacePointerEvent): void => {
      const active = dragRef.current;
      if (
        !active ||
        active.instanceId !== inst.instanceId ||
        active.pointerId !== event.pointerId
      ) {
        return;
      }
      const dx = event.clientX - active.startClientX;
      const dy = event.clientY - active.startClientY;
      const moved = active.moved || Math.hypot(dx, dy) > 6;
      if (!moved) return;
      const firstMove = !active.moved;
      if (firstMove) {
        event.setPointerCapture();
        active.moved = true;
      }
      active.dx = dx;
      active.dy = dy;
      layerHandles.current.get(inst.instanceId)?.set({ x: dx, y: dy });

      const snap = resolveMagneticDrop({
        spec: dragCtx.current.spec,
        placed: dragCtx.current.placements,
        family: inst.family,
        x: active.originX + dx,
        y: active.originY + dy,
        excludeId: inst.instanceId,
      });
      const relocKey = snap.relocated.map((r) => `${r.instanceId}:${r.col},${r.row}`).join('|');
      if (
        firstMove ||
        snap.col !== active.col ||
        snap.row !== active.row ||
        relocKey !== active.relocKey
      ) {
        active.col = snap.col;
        active.row = snap.row;
        active.relocKey = relocKey;
        setDrag({
          instanceId: inst.instanceId,
          moved: true,
          previewRect: snap.rect,
          relocated: snap.relocated,
        });
      }
    },
    [],
  );

  const onWidgetUp = React.useCallback((inst: DesktopWidgetInstance): void => {
    const active = dragRef.current;
    if (!active || active.instanceId !== inst.instanceId) return;
    dragRef.current = null;
    layerHandles.current.get(inst.instanceId)?.set({ x: 0, y: 0 });
    setDrag(null);
    if (!active.moved) return;
    dragCtx.current.widgetsPort?.moveDesktopWidget({
      instanceId: inst.instanceId,
      screen: dragCtx.current.screen,
      x: active.originX + active.dx,
      y: active.originY + active.dy,
    });
  }, []);

  const relocMap = React.useMemo(
    () => new Map((drag?.relocated ?? []).map((r) => [r.instanceId, r])),
    [drag?.relocated],
  );

  if (!widgetsPort || !widgetState) return null;
  if (!slice.showForView || slice.isFullSpace) return null;
  if (!slice.widgetWishes.showOnDesktop && !slice.editMode) return null;
  if (
    !slice.widgetWishes.showInWindowedMode &&
    slice.hasVisibleWindows &&
    !slice.bare &&
    !slice.editMode
  ) {
    return null;
  }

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
          zIndex: slice.editMode ? 3990 : 1,
        },
        pointerEvents: 'none',
      }}
    >
      {slice.editMode && (
        <Box
          ariaHidden
          dataKind="widget-edit-backdrop"
          onPress={() => shell.set({ widgetGallery: null })}
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            pointerEvents: 'auto',
            material: new SolidMaterial(rgba(0, 0, 0, 0.12)),
          }}
        />
      )}
      {activePreview && <WidgetSnapOutline rect={activePreview} />}

      {instances.map((inst) => {
        const provider = widgetsPort.providerOf(inst.widgetId);
        if (!provider) return null;
        const relocated = relocMap.get(inst.instanceId);
        const slotCol = relocated ? relocated.col : inst.col;
        const slotRow = relocated ? relocated.row : inst.row;
        const rect = widgetRectOnGrid(spec, slotCol, slotRow, inst.family);
        const isDragging = drag?.instanceId === inst.instanceId && drag.moved;
        const isConfigOpen = configuringId === inst.instanceId;
        const screenRect = {
          x: frame.x + rect.x,
          y: frame.y + rect.y,
          width: rect.width,
          height: rect.height,
        };
        const occluded =
          !slice.editMode &&
          !isDragging &&
          !isConfigOpen &&
          occluders !== undefined &&
          occluders.length > 0 &&
          isCoveredBy(screenRect, occluders);
        const covered =
          !occluded &&
          !slice.editMode &&
          !isDragging &&
          !isConfigOpen &&
          fullOccluders !== undefined &&
          fullOccluders.length > 0 &&
          isCoveredBy(screenRect, fullOccluders);
        const renderingMode = resolveWidgetRenderingMode({
          style: slice.widgetWishes.style,
          surface: 'desktop',
          desktopFocused: slice.desktopFocused,
          editMode: slice.editMode,
          prefersFullColor: provider.manifest.prefersFullColor,
        });

        return (
          <DesktopWidgetSlot
            key={inst.instanceId}
            port={widgetsPort}
            provider={provider}
            inst={inst}
            rect={rect}
            frame={frame}
            insetsTop={screen.insets.top}
            renderingMode={renderingMode}
            clear={slice.clear}
            wallpaper={slice.wallpaper}
            dark={slice.dark}
            editMode={slice.editMode}
            isDragging={isDragging}
            isConfigOpen={isConfigOpen}
            occluded={occluded}
            covered={covered}
            removing={removingIds.has(inst.instanceId)}
            data={widgetDataOf(widgetsPort, provider, inst)}
            layerRef={layerRefFor(inst.instanceId)}
            onDown={onWidgetDown}
            onMove={onWidgetMove}
            onUp={onWidgetUp}
            onCancel={resetActiveDrag}
            onOpenApp={openApp}
            onEditConfig={setConfiguringId}
            onCloseConfig={closeConfig}
            onResize={resizeWidget}
            onRemove={removeAnimated}
            onMoveSurface={moveToNc}
          />
        );
      })}
    </Box>
  );
});
