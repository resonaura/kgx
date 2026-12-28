/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle } from '@kgx/host';
import type { Rect } from '@kgx/spaces';
import { createSpring, useKgxUi } from '@kgx/ui';
import { useShell } from '../view/context.js';
import { travelOf } from './travel.js';

interface Pose {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}
const home: Pose = { x: 0, y: 0, scale: 1, opacity: 1 };
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const unit = (x: number) => Math.max(0, Math.min(1, x));

export function poseAt(from: Pose, to: Pose, p: number): Pose {
  return {
    x: mix(from.x, to.x, p),
    y: mix(from.y, to.y, p),
    scale: mix(from.scale, to.scale, p),
    opacity: unit(mix(from.opacity, to.opacity, p)),
  };
}

/** Live contact and keyboard animation both own the same transform, including when interrupted. */
export function usePose(initial: Pose, target: Pose, origin = home, enabled = true) {
  const travel = travelOf(useShell());
  const panel = React.useSyncExternalStore(travel.subscribe, travel.panel, travel.panel);
  const layer = React.useRef<HostMotionLayerHandle>(null);
  const current = React.useRef(initial);
  const still = useKgxUi().viewport.reducedMotion;
  React.useLayoutEffect(() => {
    const paint = (from: Pose, p: number) => {
      const value = poseAt(from, target, p);
      if (still) Object.assign(value, { x: target.x, y: target.y, scale: target.scale });
      current.current = value;
      layer.current?.set(value);
    };
    if (panel && enabled) {
      const update = () => paint(origin, travel.progress);
      update();
      return travel.watch(update);
    }
    const from = current.current;
    if (
      still ||
      (from.x === target.x &&
        from.y === target.y &&
        from.scale === target.scale &&
        from.opacity === target.opacity)
    ) {
      paint(target, 1);
      return;
    }
    const spring = createSpring(0, 360, 36, (p) => paint(from, p));
    paint(from, 0);
    spring.set(1);
    return () => spring.stop();
  }, [
    panel,
    enabled,
    travel,
    still,
    target.x,
    target.y,
    target.scale,
    target.opacity,
    origin.x,
    origin.y,
    origin.scale,
    origin.opacity,
  ]);
  return { motionLayer: initial, motionLayerRef: layer };
}

export function useOverviewLayer(open: boolean) {
  const hidden = { ...home, opacity: 0 };
  return usePose(hidden, open ? home : hidden, hidden, open);
}

export function useLaunchpadLayer(open: boolean) {
  const travel = travelOf(useShell());
  const panel = React.useSyncExternalStore(travel.subscribe, travel.panel, travel.panel);
  const controlled = panel === 'launchpad';
  const hidden = { ...home, opacity: 0, scale: 1.11 };
  return usePose(hidden, open ? home : hidden, hidden, controlled);
}

/** Rectangles are in screen coordinates. The host layer is anchored at the screen origin. */
export function inverseFrame(from: Rect, to: Rect) {
  const scaleX = from.width / Math.max(1, to.width);
  const scaleY = from.height / Math.max(1, to.height);
  return { x: from.x - to.x * scaleX, y: from.y - to.y * scaleY, scaleX, scaleY };
}

const identity = { x: 0, y: 0, scaleX: 1, scaleY: 1 };

/** Lay the client out at its final size once. Animate only the compositor layer, and
 * resume a new arrangement from the currently visible rectangle if interrupted. */
export function usePlacement(rect: Rect, animate: boolean, live?: number) {
  const shell = useShell();
  const still = useKgxUi().viewport.reducedMotion;
  const layer = React.useRef<HostMotionLayerHandle>(null);
  const visible = React.useRef(rect);
  React.useLayoutEffect(() => {
    const from = visible.current;
    const draw = (p: number) => {
      const now = {
        x: mix(from.x, rect.x, p),
        y: mix(from.y, rect.y, p),
        width: mix(from.width, rect.width, p),
        height: mix(from.height, rect.height, p),
      };
      visible.current = now;
      layer.current?.set(inverseFrame(now, rect));
    };
    if (live !== undefined) {
      layer.current?.set(identity);
      const follow = () => {
        const state = shell.state();
        if (state.held?.window === live)
          visible.current = state.desktop.windows[live]?.rect ?? rect;
      };
      follow();
      return shell.subscribeWindow(live, follow);
    }
    if (
      !animate ||
      still ||
      (from.x === rect.x &&
        from.y === rect.y &&
        from.width === rect.width &&
        from.height === rect.height)
    ) {
      visible.current = rect;
      layer.current?.set(identity);
      return;
    }
    const spring = createSpring(0, 400, 38, draw);
    draw(0);
    spring.set(1);
    return () => spring.stop();
  }, [shell, live, still, animate, rect.x, rect.y, rect.width, rect.height]);
  return { motionLayer: identity, motionLayerRef: layer };
}
