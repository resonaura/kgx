/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Glass, GlassRim, KgxIcon, Pressable, Stack, Text, useKgxUi } from '@kgx/ui';
import type { ControlDefinition } from './types.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';

export function tileMetrics(def: ControlDefinition): {
  readonly w: number;
  readonly h: number;
  readonly radius: number;
  readonly isWide: boolean;
  readonly isLarge: boolean;
} {
  const isWide = def.defaultSize === '2x1' || def.defaultSize === '4x1';
  const isLarge = def.defaultSize === '2x2';
  const w = isLarge ? 132 : isWide ? 148 : 68;
  const h = isLarge ? 124 : 68;
  const radius = isLarge ? 24 : 34;
  return { w, h, radius, isWide, isLarge };
}

/** Authentic Liquid Glass + GlassRim preview for a control in the Gallery or while dragging. */
export function ControlGlassPreview({
  def,
  dragging = false,
}: {
  readonly def: ControlDefinition;
  readonly dragging?: boolean;
}): React.ReactElement {
  const localize = useLocalize();
  const { viewport } = useKgxUi();
  const { w, h, radius, isWide, isLarge } = tileMetrics(def);
  const shape = isLarge ? corners(radius, 'superellipse', 1.4) : corners(radius, 'round');
  const content = (
    <>
      <KgxIcon
        name={def.icon}
        size={isWide || isLarge ? 20 : 22}
        color={colorToken('textPrimary')}
      />
      {(isWide || isLarge) && (
        <Text size={12} weight={600} style={{ typography: { maxLines: 2, lineHeight: 1.15 } }}>
          {localize(def.shortLabel ?? def.label)}
        </Text>
      )}
    </>
  );

  // Drag ghost floats freely across desktop, so it renders full real-time backdrop Liquid Glass.
  if (dragging) {
    return (
      <Glass
        paddingPx={0}
        radiusPx={radius}
        style={{
          layout: {
            width: px(w),
            height: px(h),
            display: 'flex',
            direction: isLarge ? 'column' : 'row',
            alignItems: isLarge ? 'start' : 'center',
            justifyContent: isLarge ? 'between' : 'center',
            gap: px(8),
            padding: insets(isLarge ? 12 : 0, isWide || isLarge ? 14 : 0),
          },
          corners: shape,
          shadows: [{ offsetX: 0, offsetY: 10, blurRadius: 22, color: colorToken('shadow', 0.36) }],
        }}
      >
        {content}
      </Glass>
    );
  }

  // In-gallery previews sit atop the already-frosted vibrancy Gallery window: crisp translucent
  // glass surface + real GlassRim specular edge without spawning 55 redundant WebGL contexts.
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(w),
          height: px(h),
          display: 'flex',
          direction: isLarge ? 'column' : 'row',
          alignItems: isLarge ? 'start' : 'center',
          justifyContent: isLarge ? 'between' : 'center',
          gap: px(8),
          padding: insets(isLarge ? 12 : 0, isWide || isLarge ? 14 : 0),
        },
        corners: shape,
        material: new SolidMaterial(colorToken('textPrimary', 0.11)),
        shadows: [{ offsetX: 0, offsetY: 3, blurRadius: 10, color: colorToken('shadow', 0.28) }],
      }}
    >
      {content}
      {!viewport.reducedTransparency && (
        <GlassRim
          preset={isLarge ? 'card' : 'pill'}
          continuous={isLarge}
          radiusPx={radius}
          opacity={0.78}
        />
      )}
    </Box>
  );
}

/** One item inside the Edit Controls Gallery with click-to-add, drag-to-place, and Menu Bar pin. */
export function GalleryControlTile({
  def,
  pinned,
  onAdd,
  onTogglePin,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
}: {
  readonly def: ControlDefinition;
  readonly pinned: boolean;
  readonly onAdd: (def: ControlDefinition) => void;
  readonly onTogglePin: (id: string) => void;
  readonly onDragStart: (def: ControlDefinition, ev: HostSurfacePointerEvent) => void;
  readonly onDragMove: (ev: HostSurfacePointerEvent) => void;
  readonly onDragEnd: (ev: HostSurfacePointerEvent) => void;
  readonly onDragCancel: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const name = localize(def.label);
  const [hovered, setHovered] = React.useState(false);
  const { w } = tileMetrics(def);

  return (
    <Stack
      gapPx={6}
      align="center"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      style={{ layout: { width: px(Math.max(w, 96)), position: 'relative' } }}
    >
      <Box style={{ layout: { position: 'relative' } }}>
        <Box
          role="button"
          ariaLabel={t('Add or drag {name}', { name })}
          onPointerDownEvent={(ev) => onDragStart(def, ev)}
          onPointerMoveEvent={onDragMove}
          onPointerUpEvent={onDragEnd}
          onPointerCancel={onDragCancel}
          style={{ layout: { position: 'relative' }, cursor: 'grab' }}
        >
          <Box style={{ pointerEvents: 'none' }}>
            <ControlGlassPreview def={def} />
          </Box>
        </Box>

        {hovered && (
          <Pressable
            ariaLabel={t('Add {name}', { name })}
            onActivate={() => onAdd(def)}
            style={{
              layout: {
                position: 'absolute',
                inset: { left: px(-5), top: px(-5) },
                width: px(22),
                height: px(22),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 4,
              },
              corners: corners(11, 'round'),
              material: new SolidMaterial(rgba(48, 209, 88, 0.96)),
              cursor: 'pointer',
            }}
          >
            <KgxIcon name="plus" size={13} strokeWidth={2.6} color={rgba(255, 255, 255, 0.98)} />
          </Pressable>
        )}

        {(hovered || pinned) && (
          <Pressable
            ariaLabel={
              pinned
                ? t('Remove {name} from Menu Bar', { name })
                : t('Pin {name} to Menu Bar', { name })
            }
            onActivate={() => onTogglePin(def.id)}
            style={{
              layout: {
                position: 'absolute',
                inset: { right: px(-5), top: px(-5) },
                width: px(20),
                height: px(20),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 4,
              },
              corners: corners(10, 'round'),
              material: new SolidMaterial(pinned ? colorToken('accent') : rgba(32, 34, 40, 0.86)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.26) },
              cursor: 'pointer',
            }}
          >
            <KgxIcon name="pin" size={10} color={rgba(255, 255, 255, 0.95)} />
          </Pressable>
        )}
      </Box>
      <Text
        size={11}
        tone="primary"
        style={{ typography: { align: 'center', maxLines: 2, lineHeight: 1.25 } }}
      >
        {name}
      </Text>
    </Stack>
  );
}
