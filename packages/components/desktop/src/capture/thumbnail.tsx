/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  Glass,
  Image,
  KgxIcon,
  Pressable,
  Row,
  Stack,
  Text,
  type MenuEntry,
} from '@kgx/ui';
import type { CaptureController } from './controller.js';
import type { FloatingThumbnailItem } from './types.js';
import { useTranslation } from '../locale/i18n.js';

function formatDuration(ms: number | undefined): string {
  const sec = Math.max(0, Math.round((ms ?? 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const ThumbnailCard = React.memo(function ThumbnailCard({
  item,
  controller,
  onDropAt,
}: {
  readonly item: FloatingThumbnailItem;
  readonly controller: CaptureController;
  readonly onDropAt?: (item: FloatingThumbnailItem, clientX: number, clientY: number) => boolean;
}): React.ReactElement {
  const t = useTranslation();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const dragRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    moved: boolean;
  } | null>(null);
  const [dragVisual, setDragVisual] = React.useState<{
    readonly dx: number;
    readonly dy: number;
  } | null>(null);
  const liveRef = React.useRef({ item, controller, onDropAt });
  liveRef.current = { item, controller, onDropAt };

  const { artifact } = item;

  const menuItems: readonly MenuEntry[] = [
    {
      label: t('Save to Desktop'),
      onSelect: () => {
        void controller
          .saveArtifactToDesktop(artifact.id)
          .then(() => controller.commitAndDismissThumbnail(artifact.id));
      },
    },
    {
      label: t('Copy to Clipboard'),
      onSelect: () => void controller.copyArtifact(artifact.id),
    },
    {
      label: t('Show in Files'),
      onSelect: () => controller.revealInFiles(artifact.id),
    },
    'separator',
    {
      label: t('Delete'),
      destructive: true,
      onSelect: () => void controller.deleteThumbnail(artifact.id),
    },
  ];

  const onDown = (ev: HostSurfacePointerEvent): void => {
    if (ev.button === 2) {
      ev.preventDefault?.();
      setMenuOpen(true);
      return;
    }
    if (ev.button !== 0 || ev.fromControl) return;
    ev.setPointerCapture();
    dragRef.current = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      dx: 0,
      dy: 0,
      moved: false,
    };
  };

  const onMove = (ev: HostSurfacePointerEvent): void => {
    const d = dragRef.current;
    if (!d || d.pointerId !== ev.pointerId) return;
    d.dx = ev.clientX - d.startX;
    d.dy = ev.clientY - d.startY;
    if (!d.moved && Math.hypot(d.dx, d.dy) < 6) return;
    d.moved = true;
    setDragVisual({ dx: d.dx, dy: d.dy });
  };

  const onUp = (ev: HostSurfacePointerEvent): void => {
    const d = dragRef.current;
    if (!d || d.pointerId !== ev.pointerId) return;
    dragRef.current = null;
    setDragVisual(null);
    const { item: curItem, controller: ctrl, onDropAt: drop } = liveRef.current;
    if (!d.moved) {
      ctrl.openPreview(curItem.artifact.id);
      return;
    }
    if (d.dx > 72 && Math.abs(d.dy) < 60) {
      void ctrl.commitAndDismissThumbnail(curItem.artifact.id);
      return;
    }
    if (drop && drop(curItem, ev.clientX, ev.clientY)) {
      void ctrl.commitAndDismissThumbnail(curItem.artifact.id);
    }
  };

  return (
    <Box
      dataKind="capture-floating-thumbnail"
      motion={{
        initial: { opacity: 0, x: 42, scale: 0.9 },
        animate: { opacity: 1, x: 0, scale: 1 },
        durationMs: 260,
        ease: 'easeOut',
      }}
      onPointerEnter={() => controller.hoverThumbnail(artifact.id, true)}
      onPointerLeave={() => controller.hoverThumbnail(artifact.id, false)}
      onPointerDownEvent={onDown}
      onPointerMoveEvent={onMove}
      onPointerUpEvent={onUp}
      onPointerCancel={() => {
        dragRef.current = null;
        setDragVisual(null);
      }}
      onSecondaryPress={() => setMenuOpen(true)}
      style={{
        layout: { position: 'relative', width: px(164), flexShrink: 0 },
        ...(dragVisual
          ? {
              transform: { translateX: dragVisual.dx, translateY: dragVisual.dy, scale: 0.96 },
              opacity: Math.max(0.35, 1 - Math.max(0, dragVisual.dx) / 180),
            }
          : {}),
        cursor: dragVisual ? 'grab' : 'pointer',
        pointerEvents: 'auto',
      }}
    >
      <ActionMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        placement="top"
        align="end"
        aria-label={t('Capture thumbnail actions')}
        items={menuItems}
        trigger={
          <Glass
            paddingPx={5}
            radiusPx={14}
            style={{
              layout: { position: 'relative', width: px(164) },
              shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 32, color: colorToken('shadow') }],
            }}
          >
            <Stack gapPx={4}>
              <Box
                style={{
                  layout: {
                    position: 'relative',
                    width: pct(100),
                    height: px(98),
                    overflow: 'hidden',
                  },
                  corners: corners(9, 'round'),
                  material: new SolidMaterial(rgba(16, 18, 22, 0.9)),
                }}
              >
                {artifact.kind === 'image' && artifact.dataUrl ? (
                  <Image
                    src={artifact.dataUrl}
                    alt={artifact.filename}
                    objectFit="cover"
                    style={{ layout: { width: pct(100), height: pct(100) } }}
                  />
                ) : (
                  <Box
                    style={{
                      layout: {
                        width: pct(100),
                        height: pct(100),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      },
                    }}
                  >
                    <KgxIcon name="film" size={28} color={rgba(255, 255, 255, 0.9)} />
                  </Box>
                )}
                {artifact.kind === 'video' && (
                  <Box
                    style={{
                      layout: {
                        position: 'absolute',
                        inset: { right: px(6), bottom: px(6) },
                        padding: insets(2, 6),
                      },
                      corners: corners(6, 'round'),
                      material: new SolidMaterial(rgba(0, 0, 0, 0.72)),
                    }}
                  >
                    <Text
                      size={10}
                      weight={600}
                      style={{
                        typography: { color: rgba(255, 255, 255, 0.95), tabularNums: true },
                      }}
                    >
                      {formatDuration(artifact.durationMs)}
                    </Text>
                  </Box>
                )}
              </Box>
              <Row justify="between" align="center" style={{ layout: { padding: insets(0, 3) } }}>
                <Text size={10.5} tone="secondary" style={{ typography: { truncate: true } }}>
                  {artifact.kind === 'video' ? t('Recording') : t('Screenshot')}
                </Text>
                <Text size={10} tone="muted">
                  {t('Click to edit')}
                </Text>
              </Row>
            </Stack>
          </Glass>
        }
      />

      {item.hovered && (
        <Pressable
          ariaLabel={t('Save and dismiss thumbnail')}
          onActivate={() => void controller.commitAndDismissThumbnail(artifact.id)}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(-6), top: px(-6) },
              width: px(20),
              height: px(20),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(10, 'round'),
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
            cursor: 'pointer',
          }}
        >
          <KgxIcon name="close" size={10} color={colorToken('textPrimary')} />
        </Pressable>
      )}
    </Box>
  );
});

/** Bottom-right post-capture Floating Thumbnails stack (pauses auto-dismiss on hover). */
export const FloatingThumbnails = React.memo(function FloatingThumbnails({
  controller,
  onDropAt,
}: {
  readonly controller: CaptureController;
  readonly onDropAt?: (item: FloatingThumbnailItem, clientX: number, clientY: number) => boolean;
}): React.ReactElement | null {
  const t = useTranslation();
  const thumbnails = React.useSyncExternalStore(
    controller.subscribe,
    () => controller.state().thumbnails,
    () => controller.state().thumbnails,
  );
  if (thumbnails.length === 0) return null;
  return (
    <Stack
      role="region"
      ariaLabel={t('Recent Captures')}
      gapPx={10}
      style={{
        layout: {
          position: 'absolute',
          inset: { right: px(18), bottom: px(92) },
          zIndex: 7400,
        },
        pointerEvents: 'none',
      }}
    >
      {thumbnails.map((item) => (
        <ThumbnailCard
          key={item.artifact.id}
          item={item}
          controller={controller}
          onDropAt={onDropAt}
        />
      ))}
    </Stack>
  );
});
