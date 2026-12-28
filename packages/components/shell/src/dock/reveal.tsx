/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Box } from '@kgx/ui';
import { boxAt, type DockSide } from './geometry.js';
import { layoutOf } from './layout.js';

const HIDE_AFTER_MS = 350;
/** Thin hotzone at the edge so auto-hidden and fullscreen docks only reveal right at the screen edge. */
export const DOCK_EDGE_TRIGGER_PX = 4;

/** Shows the dock while something holds it, and hides it a moment after the last one lets go. */
export function useDockReveal(autoHide: boolean, held: boolean) {
  const [near, setNear] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = React.useCallback((): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  React.useEffect(() => stop, [stop]);
  React.useEffect(() => {
    if (!autoHide) return;
    stop();
    setNear(false);
  }, [autoHide, stop]);
  const come = React.useCallback(() => {
    stop();
    setNear(true);
  }, [stop]);
  const leave = React.useCallback(() => {
    stop();
    timer.current = setTimeout(() => setNear(false), HIDE_AFTER_MS);
  }, [stop]);
  return {
    shown: !autoHide || near || held,
    come,
    leave,
  };
}

/**
 * Flush hotzone at the edge used when `autoHide` is active (including fullscreen mode).
 * While hidden, only this 4px strip accepts pointer input so app controls at the edge stay clickable;
 * while revealed, it bridges the margin so moving away from the edge into the Dock is seamless.
 */
export function DockEdgeTrigger({
  side,
  height,
  active,
  shown,
  dockWidth,
  edgeInset,
  edgeWidth,
  onEnter,
  onLeave,
}: {
  readonly side: DockSide;
  readonly height: number;
  readonly active: boolean;
  readonly shown: boolean;
  readonly dockWidth: number;
  readonly edgeInset: number;
  readonly edgeWidth?: number;
  readonly onEnter: () => void;
  readonly onLeave: () => void;
}): React.ReactElement | null {
  if (!active) return null;
  const stripWidth = Math.max(dockWidth, edgeWidth ?? dockWidth);
  const stripLeft = (dockWidth - stripWidth) / 2;
  const stripHeight = shown ? Math.max(DOCK_EDGE_TRIGGER_PX, edgeInset) : DOCK_EDGE_TRIGGER_PX;
  return (
    <Box
      ariaHidden
      dataKind="dock-edge-trigger"
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      style={{
        layout: layoutOf(
          boxAt(side, height, stripLeft, height + edgeInset - stripHeight, stripWidth, stripHeight),
        ),
        pointerEvents: 'auto',
      }}
    />
  );
}
