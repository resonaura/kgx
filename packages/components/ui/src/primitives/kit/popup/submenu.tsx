/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { menuContract } from '@kgx/contracts';
import { colorToken, corners, insets, type UiStyleSpec } from '@kgx/ir';
import { SkinRim, useSkin } from '../../../design/skin.js';
import { createGlassSurfaceMaterial } from '../../../tokens/controls.js';
import { useRetroLook, type RetroMotionProfile } from '../../../tokens/retro.js';
import { useKgxUi } from '../../context.js';
import { Box } from '../../elements.js';
import { KgxPopover } from '../../feedback.js';
import { useMenuMetrics } from '../picker/metrics.js';
import { themedEntranceTransform, useThemedPresence } from './motion.js';

/** Shared glass/retro menu card surface style with no hardcoded center origin so popovers grow from their anchor. */
export function useMenuSurfaceStyle(
  open: boolean,
  scaleFrom = 0.78,
  radiusOverride?: number,
): {
  readonly shown: boolean;
  readonly surfaceStyle: UiStyleSpec;
  readonly skin: ReturnType<typeof useSkin>;
  readonly retro: ReturnType<typeof useRetroLook>;
  readonly radius: number;
  readonly profile?: RetroMotionProfile;
} {
  const ctx = useKgxUi();
  const skin = useSkin(menuContract.name);
  const retro = useRetroLook();
  const { radius: menuRadius } = useMenuMetrics();
  const radius = radiusOverride ?? menuRadius;
  const { shown, progress: morph, profile } = useThemedPresence(open, ctx.viewport.reducedMotion);
  const motionBlur =
    !ctx.viewport.reducedMotion && profile?.mode !== 'instant' && morph < 0.995
      ? Number(((1 - morph) * 6).toFixed(2))
      : undefined;
  const surfaceStyle = retro
    ? {
        layout: { padding: insets(0), overflow: 'hidden' as const },
        ...retro.menuSurface,
        opacity: profile?.mode === 'instant' ? 1 : morph,
        transform: themedEntranceTransform(morph, profile, scaleFrom),
        ...(motionBlur ? { blur: motionBlur } : {}),
      }
    : skin.style(
        'surface',
        {
          layout: { padding: insets(0), overflow: 'hidden' },
          material: createGlassSurfaceMaterial(ctx.theme, {
            variant: 'menu',
            rimPreset: 'none',
            reducedTransparency: ctx.viewport.reducedTransparency,
          }),
          corners: corners(radius, 'superellipse', 1.4),
          border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
          shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 40, color: colorToken('shadow') }],
          opacity: morph,
          transform: { scale: Number((scaleFrom + (1 - scaleFrom) * morph).toFixed(3)) },
          ...(motionBlur ? { blur: motionBlur } : {}),
        },
        ['overlay', 'surface'],
      );
  return { shown, surfaceStyle, skin, retro, radius, profile };
}

/**
 * Renders a nested submenu as its own floating `<KgxPopover>` anchored beside its parent row
 * instead of replacing the parent menu's rows.
 */
export function SubmenuPopover({
  open,
  trigger,
  onKeepOpen,
  onScheduleClose,
  onCloseSubmenu,
  children,
}: {
  readonly open: boolean;
  readonly trigger: React.ReactElement;
  readonly onKeepOpen: () => void;
  readonly onScheduleClose: () => void;
  readonly onCloseSubmenu: () => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const ctx = useKgxUi();
  const { shown, surfaceStyle, skin, retro, radius } = useMenuSurfaceStyle(open, 0.86);

  return (
    <KgxPopover
      viewportLayer
      open={shown}
      closing={!open}
      placement="right"
      align="start"
      onOpenChange={(next) => {
        if (!next) onCloseSubmenu();
      }}
      trigger={trigger}
      style={surfaceStyle}
    >
      <Box
        onPointerEnter={onKeepOpen}
        onPointerLeave={onScheduleClose}
        style={{ layout: { position: 'relative' } }}
      >
        {children}
        {!retro && !ctx.viewport.reducedTransparency && (
          <SkinRim skin={skin} preset="panel" radiusPx={radius} opacity={0.68} />
        )}
      </Box>
    </KgxPopover>
  );
}
