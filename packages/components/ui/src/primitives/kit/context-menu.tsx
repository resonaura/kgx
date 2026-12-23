/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { singleOutline } from '../outline.js';
import * as React from 'react';
import { menuContract } from '@kgx/contracts';
import { SkinRim, useSkin } from '../../design/skin.js';
import { colorToken, corners, insets, px } from '@kgx/ir';
import type { UiStyleSpec } from '@kgx/ir';
import { createGlassSurfaceMaterial } from '../../tokens/controls.js';
import { useWritingStyle } from '../../adaptive/direction.js';
import { composeStyles } from '../../styles/sheet.js';
import { useKgxUi } from '../context.js';
import { useRetroLook } from '../../tokens/retro.js';
import { Box } from '../elements.js';
import { useMenuMetrics } from './picker/metrics.js';
import { MenuCardRows, type MenuEntry } from './menu.js';
import { themedEntranceTransform, useThemedPresence } from './popup/motion.js';

export interface ContextMenuProps {
  readonly id?: string;
  readonly items: readonly MenuEntry[];
  readonly 'aria-label': string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly onOpenChange?: (open: boolean) => void;
  readonly children?: React.ReactNode;
}

export function ContextMenu({
  id,
  items,
  'aria-label': ariaLabel,
  disabled = false,
  className,
  style,
  onOpenChange,
  children,
}: ContextMenuProps): React.ReactElement {
  const ctx = useKgxUi();
  const retro = useRetroLook();
  const { radius, row } = useMenuMetrics();
  const skin = useSkin(menuContract.name);
  const [open, setOpen] = React.useState(false);
  const [point, setPoint] = React.useState({ x: 80, y: 80 });
  const { progress: morph, profile } = useThemedPresence(open, ctx.viewport.reducedMotion);
  const holdTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = React.useRef({ x: 0, y: 0 });
  const lastPointerRef = React.useRef({ x: 120, y: 120 });

  const updateOpen = React.useCallback(
    (next: boolean) => {
      setOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  const openAt = (x: number, y: number) => {
    setPoint({ x, y });
    updateOpen(true);
  };
  React.useEffect(() => {
    if (!open) return undefined;
    const unsub = ctx.host.subscribeEscape?.(() => updateOpen(false));
    return () => {
      unsub?.();
    };
  }, [ctx.host, open, updateOpen]);

  const cancelTouchHold = () => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  React.useEffect(() => () => cancelTouchHold(), []);
  const overlay = open ? (
    <MenuLayer
      point={point}
      onOpenChange={updateOpen}
      style={
        retro
          ? {
              layout: {
                padding: insets(0),
                maxHeight: px(Math.max(row, ctx.viewport.height - 16)),
                overflow: 'auto',
              },
              ...retro.menuSurface,
              opacity: profile?.mode === 'instant' ? 1 : morph,
              transform: themedEntranceTransform(morph, profile, 0.86),
            }
          : skin.style(
              'surface',
              {
                layout: {
                  padding: insets(0),
                  maxHeight: px(Math.max(row, ctx.viewport.height - 16)),
                  overflow: 'auto',
                },
                material: createGlassSurfaceMaterial(ctx.theme, {
                  variant: 'menu',
                  rimPreset: 'none',
                  reducedTransparency: ctx.viewport.reducedTransparency,
                }),
                corners: corners(radius, 'superellipse', 1.4),
                border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
                shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 40, color: colorToken('shadow') }],
                opacity: morph,
                transform: { scale: Number((0.86 + 0.14 * morph).toFixed(3)) },
              },
              ['overlay', 'surface'],
            )
      }
    >
      <MenuCardRows
        items={items}
        ariaLabel={ariaLabel}
        onClose={() => updateOpen(false)}
        onChoose={(item) => {
          updateOpen(false);
          item.onSelect?.();
        }}
      />
      {!retro && !ctx.viewport.reducedTransparency && (
        <SkinRim skin={skin} preset="panel" radiusPx={radius} opacity={0.68} />
      )}
    </MenuLayer>
  ) : null;

  return (
    <Box
      id={id}
      className={className}
      style={style}
      onPointerDownEvent={(ev) => {
        lastPointerRef.current = { x: ev.clientX, y: ev.clientY };
        cancelTouchHold();
        if (disabled || ev.pointerType !== 'touch') return;
        touchStartRef.current = { x: ev.clientX, y: ev.clientY };
        holdTimerRef.current = setTimeout(() => {
          openAt(touchStartRef.current.x, touchStartRef.current.y);
        }, 500);
      }}
      onPointerMoveEvent={(ev) => {
        lastPointerRef.current = { x: ev.clientX, y: ev.clientY };
        if (
          holdTimerRef.current !== null &&
          Math.hypot(ev.clientX - touchStartRef.current.x, ev.clientY - touchStartRef.current.y) >
            10
        ) {
          cancelTouchHold();
        }
      }}
      onPointerUpEvent={cancelTouchHold}
      onPointerCancel={cancelTouchHold}
      onContextMenu={
        disabled
          ? undefined
          : (ev) => {
              ev.preventDefault();
              openAt(ev.clientX, ev.clientY);
            }
      }
      onSecondaryPress={
        disabled ? undefined : (pos = lastPointerRef.current) => openAt(pos.x, pos.y)
      }
    >
      {children}
      {overlay}
    </Box>
  );
}

export const KgxContextMenu = ContextMenu;

export function MenuLayer({
  point,
  style,
  children,
  className,
  onOpenChange,
}: {
  point: { x: number; y: number };
  style: UiStyleSpec;
  className?: string;
  children: React.ReactNode;
  onOpenChange: (open: boolean) => void;
}) {
  const ctx = useKgxUi();
  const writing = useWritingStyle();
  if (ctx.contentHost.renderPopover) {
    const surface = singleOutline({ style: composeStyles(writing, style), children }, ctx);
    return ctx.contentHost.renderPopover(
      {
        open: true,
        placement: 'bottom',
        anchorPoint: point,
        portal: ctx.portal,
        onOpenChange,
        className,
        anchorStyle: { layout: { position: 'absolute', width: px(0), height: px(0) } },
        surfaceStyle: surface.style,
        trigger: null,
        children: surface.children,
      },
      ctx,
    );
  }
  const layer = (
    <Box
      onBackdropPress={() => onOpenChange(false)}
      stopPropagation
      style={{ layout: { position: 'fixed', inset: insets(0), zIndex: 720 } }}
    >
      <Box
        stopPropagation
        className={className}
        style={{
          ...style,
          layout: {
            ...style.layout,
            position: 'fixed',
            inset: {
              left: px(Math.max(8, Math.min(point.x, ctx.viewport.width - 216))),
              top: px(Math.max(8, Math.min(point.y, ctx.viewport.height - 240))),
            },
          },
        }}
      >
        {children}
      </Box>
    </Box>
  );
  return <>{ctx.portal ? ctx.portal(layer) : layer}</>;
}
