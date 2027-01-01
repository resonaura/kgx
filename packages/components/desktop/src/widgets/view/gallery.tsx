/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import type { Rect, Screen } from '@kgx/spaces';
import { usePointerHandlers } from '@kgx/shell';
import { Box, Button, Glass, ScrollView, Text } from '@kgx/ui';
import { useShell, useShellSelector } from '../../view/context.js';
import { useWindowMaterial } from '../../view/material.js';
import { gridSpecForScreen, resolveMagneticDrop, type GridPlacement } from '../core/grid.js';
import type { DesktopWidgetInstance } from '../core/store.js';
import {
  defaultWidgetConfig,
  WIDGET_FAMILY_METRICS,
  type WidgetConfig,
  type WidgetFamily,
  type WidgetManifest,
} from '../sdk/types.js';
import { WidgetCard } from './card.js';
import { WidgetSnapOutline } from './desktop-layer.js';
import { GallerySidebar, GalleryWidgetItem } from './gallery-item.js';
import { useTranslation } from '../../locale/i18n.js';

interface GalleryDrag {
  readonly widgetId: string;
  readonly family: WidgetFamily;
  readonly config?: WidgetConfig;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly active: boolean;
  readonly previewRect: Rect | null;
}

const NOOP_SUB = (): (() => void) => () => undefined;
const READ_NULL = (): null => null;

/** A widget is pressed in the tray, and the whole screen follows it from there. */
function DragSurface({
  onDragMove,
  onDragEnd,
  onDragCancel,
  ...box
}: React.ComponentProps<typeof Box> & {
  readonly onDragMove: (event: HostSurfacePointerEvent) => void;
  readonly onDragEnd: () => void;
  readonly onDragCancel: () => void;
}): React.ReactElement {
  const handlers = usePointerHandlers({
    down: () => undefined,
    move: onDragMove,
    up: onDragEnd,
    cancel: onDragCancel,
  });
  return <Box {...box} {...handlers} />;
}

/**
 * Floating frosted-glass "Edit Widgets" gallery sliding smoothly from the bottom of the screen
 * with live search, app category sidebar, size selectors, click-to-add, and drag-out to Desktop.
 */
export const WidgetGallery = React.memo(function WidgetGallery({
  screen,
}: {
  readonly screen: Screen;
}): React.ReactElement | null {
  const t = useTranslation();
  const shell = useShell();
  const vibrancy = useWindowMaterial('vibrancy');
  const widgetsPort = shell.ports.widgets;

  const { target, dark, wallpaper, clear } = useShellSelector(
    ({ widgetGallery, wishes }) => ({
      target: widgetGallery,
      dark: wishes.dark,
      wallpaper: wishes.wallpaper,
      clear: wishes.icons === 'clear',
    }),
    (a, b) =>
      a.target === b.target &&
      a.dark === b.dark &&
      a.wallpaper === b.wallpaper &&
      a.clear === b.clear,
  );

  const widgetState = React.useSyncExternalStore(
    widgetsPort?.subscribe ?? NOOP_SUB,
    widgetsPort?.state ?? READ_NULL,
    widgetsPort?.state ?? READ_NULL,
  );

  const [query, setQuery] = React.useState('');
  const [selectedApp, setSelectedApp] = React.useState<string>('all');
  const [drag, setDrag] = React.useState<GalleryDrag | null>(null);
  // Native presses may precede pointer-up. Browser clicks follow it.
  const gesture = React.useRef<GalleryDrag | null>(null);
  const dropped = React.useRef(false);
  const resetDrag = (): void => {
    gesture.current = null;
    setDrag(null);
  };

  React.useEffect(() => {
    if (!target) {
      setQuery('');
      setSelectedApp('all');
      resetDrag();
    }
  }, [target]);

  if (!target || !widgetsPort || !widgetState) return null;

  const manifests = widgetState.manifests;
  const appGroups = new Map<string, { readonly appId: string; readonly appName: string }>();
  for (const m of manifests) {
    if (!appGroups.has(m.appId)) appGroups.set(m.appId, { appId: m.appId, appName: m.appName });
  }
  const categories = [...appGroups.values()];

  const q = query.trim().toLowerCase();
  const filtered: readonly WidgetManifest[] = manifests.filter((m) => {
    if (selectedApp !== 'all' && m.appId !== selectedApp) return false;
    if (q !== '') {
      const hay = `${m.appName} ${m.displayName} ${m.description}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const spec = gridSpecForScreen(screen);
  const placed: GridPlacement[] = widgetState.instances
    .filter((i): i is DesktopWidgetInstance => i.surface === 'desktop' && i.screenId === screen.id)
    .map(({ instanceId, family, col, row }) => ({ instanceId, family, col, row }));

  const close = (): void => shell.set({ widgetGallery: null });

  const handleAdd = (widgetId: string, family: WidgetFamily, config?: WidgetConfig): void => {
    if (gesture.current?.active || dropped.current) return;
    widgetsPort.addWidget({
      widgetId,
      family,
      surface: target,
      screen,
      ...(config ? { config } : {}),
    });
  };

  const handleStartDrag = (
    widgetId: string,
    family: WidgetFamily,
    event: HostSurfacePointerEvent,
    config?: WidgetConfig,
  ): void => {
    if (event.button !== 0) return;
    dropped.current = false;
    gesture.current = {
      widgetId,
      family,
      ...(config ? { config } : {}),
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      active: false,
      previewRect: null,
    };
  };

  const handleDragMove = (event: HostSurfacePointerEvent): void => {
    const drag = gesture.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const moved =
      drag.active || Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 10;
    if (!moved) return;
    if (!drag.active) event.setPointerCapture();
    const metrics = WIDGET_FAMILY_METRICS[drag.family];
    const snap = resolveMagneticDrop({
      spec,
      placed,
      family: drag.family,
      x: event.clientX - screen.frame.x - metrics.width / 2,
      y: event.clientY - screen.frame.y - metrics.height / 2,
    });
    gesture.current = {
      ...drag,
      active: true,
      clientX: event.clientX,
      clientY: event.clientY,
      previewRect: snap.rect,
    };
    setDrag(gesture.current);
  };

  const handleDragEnd = (): void => {
    const finished = gesture.current;
    resetDrag();
    if (!finished?.active) return;
    dropped.current = true;
    setTimeout(() => {
      dropped.current = false;
    }, 0);
    const trayHeight = Math.min(450, Math.max(320, Math.round(screen.frame.height * 0.52)));
    const trayTop = screen.frame.height - trayHeight - 18;
    const localY = finished.clientY - screen.frame.y;
    if (localY < trayTop + 20) {
      const metrics = WIDGET_FAMILY_METRICS[finished.family];
      const snap = resolveMagneticDrop({
        spec,
        placed,
        family: finished.family,
        x: finished.clientX - screen.frame.x - metrics.width / 2,
        y: localY - metrics.height / 2,
      });
      widgetsPort.addWidget({
        widgetId: finished.widgetId,
        family: finished.family,
        surface: 'desktop',
        screen,
        preferredCol: snap.col,
        preferredRow: snap.row,
        ...(finished.config ? { config: finished.config } : {}),
      });
    }
  };

  const trayHeight = Math.min(450, Math.max(320, Math.round(screen.frame.height * 0.52)));
  const dragProvider = drag?.active ? widgetsPort.providerOf(drag.widgetId) : undefined;
  const dragMetrics = drag?.active ? WIDGET_FAMILY_METRICS[drag.family] : undefined;

  return (
    <DragSurface
      role="dialog"
      ariaLabel={t('Edit Widgets')}
      dataKind="widget-gallery"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
      onDragMove={handleDragMove}
      onDragEnd={handleDragEnd}
      onDragCancel={resetDrag}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 6700 },
        pointerEvents: 'none',
      }}
    >
      {target === 'notificationCenter' && !drag?.active && (
        <Box
          ariaHidden
          onPress={close}
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            material: new SolidMaterial(rgba(0, 0, 0, 0.12)),
            pointerEvents: 'auto',
          }}
        />
      )}

      {drag?.active && drag.previewRect && <WidgetSnapOutline rect={drag.previewRect} />}

      {drag?.active && dragProvider && dragMetrics && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: {
                left: px(drag.clientX - screen.frame.x - dragMetrics.width / 2),
                top: px(drag.clientY - screen.frame.y - dragMetrics.height / 2),
              },
              zIndex: 6720,
            },
            pointerEvents: 'none',
          }}
        >
          <WidgetCard
            port={widgetsPort}
            provider={dragProvider}
            instanceId={`drag:${drag.widgetId}`}
            family={drag.family}
            surface="gallery"
            config={drag.config ?? defaultWidgetConfig(dragProvider.manifest.configurationSchema)}
            data={dragProvider.placeholder(
              drag.family,
              drag.config ?? defaultWidgetConfig(dragProvider.manifest.configurationSchema),
            )}
            width={dragMetrics.width}
            height={dragMetrics.height}
            renderingMode="fullColor"
            wallpaper={wallpaper}
            dark={dark}
            clear={clear}
            editMode={false}
            dragging
            onOpenApp={() => undefined}
          />
        </Box>
      )}

      <Box
        motion={{
          initial: { opacity: 0, y: 44 },
          animate: { opacity: drag?.active ? 0.55 : 1, y: 0 },
          durationMs: 240,
          ease: 'easeOut',
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(24), right: px(24), bottom: px(18) },
            display: 'flex',
            direction: 'row',
            justifyContent: 'center',
            zIndex: 6710,
          },
          pointerEvents: 'none',
        }}
      >
        <Glass
          paddingPx={0}
          radiusPx={24}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              width: pct(100),
              maxWidth: px(940),
              height: px(trayHeight),
              overflow: 'hidden',
            },
            material: vibrancy,
            shadows: [{ offsetX: 0, offsetY: 18, blurRadius: 48, color: colorToken('shadow') }],
            border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.24) },
            pointerEvents: 'auto',
          }}
        >
          <GallerySidebar
            query={query}
            onQueryChange={setQuery}
            selectedApp={selectedApp}
            onSelectApp={setSelectedApp}
            categories={categories}
          />

          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                flexGrow: 1,
                minWidth: px(0),
                height: pct(100),
              },
            }}
          >
            <ScrollView
              ariaLabel={t('Widget Previews')}
              style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
            >
              <Box
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    wrap: 'wrap',
                    alignItems: 'start',
                    gap: px(14),
                    padding: insets(16),
                    width: pct(100),
                  },
                }}
              >
                {filtered.length === 0 ? (
                  <Box
                    style={{
                      layout: {
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: pct(100),
                        padding: insets(48, 16),
                      },
                    }}
                  >
                    <Text size={13} tone="secondary">
                      {t('No matching widgets')}
                    </Text>
                  </Box>
                ) : (
                  filtered.map((m) => {
                    const provider = widgetsPort.providerOf(m.id);
                    if (!provider) return null;
                    return (
                      <GalleryWidgetItem
                        key={m.id}
                        provider={provider}
                        target={target}
                        wallpaper={wallpaper}
                        dark={dark}
                        clear={clear}
                        onAdd={handleAdd}
                        onStartDrag={handleStartDrag}
                      />
                    );
                  })
                )}
              </Box>
            </ScrollView>

            <Box
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  justifyContent: 'between',
                  height: px(48),
                  padding: insets(0, 16),
                  flexShrink: 0,
                },
                border: {
                  width: 0,
                  style: 'solid',
                  color: rgba(0, 0, 0, 0),
                  sides: { top: { width: 1, color: colorToken('borderSubtle') } },
                },
              }}
            >
              <Text size={11.5} tone="secondary">
                {target === 'notificationCenter'
                  ? t('Click a widget to add to Notification Center, or drag onto Desktop.')
                  : t('Click a widget to add, or drag anywhere onto the Desktop.')}
              </Text>
              <Button size="sm" variant="primary" onClick={close}>
                {t('Done')}
              </Button>
            </Box>
          </Box>
        </Glass>
      </Box>
    </DragSurface>
  );
});
