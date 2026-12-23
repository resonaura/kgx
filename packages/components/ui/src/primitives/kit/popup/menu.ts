/* SPDX-License-Identifier: Apache-2.0. */
import type * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import type { HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';

export const pullResistance = (delta: number): number =>
  Math.sign(delta) * 7 * (1 - Math.exp((-Math.abs(delta) * 0.12) / 7));

export const menuRowBase = (
  compact: boolean,
  row: number,
  checkColumn: boolean,
  disabled?: boolean,
) => ({
  layout: {
    display: 'flex' as const,
    direction: 'row' as const,
    alignItems: 'center' as const,
    gap: px(compact ? 6 : 10),
    width: pct(100),
    minHeight: px(row),
    padding: compact ? insets(2, 8, 2, checkColumn ? 4 : 8) : insets(6, 12),
  },
  opacity: disabled ? 0.45 : 1,
  cursor: (disabled ? 'default' : 'pointer') as 'default' | 'pointer',
});

export const menuPullHandlers = (
  retro: boolean,
  pullLayerRef: React.RefObject<HostMotionLayerHandle | null>,
  dragRef: React.RefObject<{ id: number; x: number; y: number } | null>,
) => ({
  onPointerDownEvent: (ev: HostSurfacePointerEvent) => {
    if (retro || ev.button !== 0) return;
    dragRef.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    pullLayerRef.current?.set({ scale: 1.02 });
  },
  onPointerMoveEvent: (ev: HostSurfacePointerEvent) => {
    const g = dragRef.current;
    if (retro || !g || ev.pointerId !== g.id) return;
    pullLayerRef.current?.set({
      x: Number(pullResistance(ev.clientX - g.x).toFixed(2)),
      y: Number(pullResistance(ev.clientY - g.y).toFixed(2)),
      scale: 1.02,
    });
  },
  onPointerUpEvent: () => {
    if (retro) return;
    dragRef.current = null;
    pullLayerRef.current?.set({ x: 0, y: 0, scale: 1 });
    pullLayerRef.current?.settle?.();
  },
  onPointerCancel: () => {
    if (retro) return;
    dragRef.current = null;
    pullLayerRef.current?.set({ x: 0, y: 0, scale: 1 });
    pullLayerRef.current?.settle?.();
  },
});
