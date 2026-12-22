/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createContext, useContext, useMemo, useRef, useState } from 'react';
import type { Animated, HostInstance } from 'react-native';
import { resolveLengthToPx, type RenderContext } from '@kgx/host';
import type { LayoutStyle } from '@kgx/ir';

export interface ScrollSurface {
  readonly horizontal: boolean;
  /** How far the content has moved, followed on the thread that draws. */
  readonly offset: Animated.Value;
  readonly content: () => HostInstance | null;
  /** There is more content than room, so a drag along the axis belongs to the scroller. */
  readonly canPan: () => boolean;
}

/** The nearest scroller, for what holds to its edge or shares its gesture. */
export const ScrollSurfaceContext = createContext<ScrollSurface | null>(null);

/**
 * `position: sticky` for a vertical scroller. React Native has no such style, so the view is moved
 * down by what it has been scrolled past its place. The movement is an interpolation of the scroll
 * position and needs no JavaScript while a finger moves.
 */
export function useSticky(
  layout: LayoutStyle | undefined,
  context: RenderContext,
): {
  readonly attach: (node: HostInstance | null) => void;
  readonly onLayout: () => void;
  readonly translateY: Animated.AnimatedInterpolation<number> | undefined;
} {
  const surface = useContext(ScrollSurfaceContext);
  const node = useRef<HostInstance | null>(null);
  const [place, setPlace] = useState<number>();
  const wanted = resolveLengthToPx(layout?.inset?.top, context.viewport);
  const top = typeof wanted === 'number' ? wanted : 0;
  const sticks = layout?.position === 'sticky' && surface !== null && !surface.horizontal;
  const translateY = useMemo(() => {
    if (!sticks || place === undefined) return undefined;
    const from = Math.max(0, place - top);
    return surface.offset.interpolate({
      inputRange: [from, from + 1],
      outputRange: [Math.max(0, top - place), Math.max(0, top - place) + 1],
      extrapolateLeft: 'clamp',
      extrapolateRight: 'extend',
    });
  }, [place, sticks, surface, top]);
  return {
    attach: (next) => {
      node.current = next;
    },
    onLayout: () => {
      const content = sticks ? surface.content() : null;
      if (content && node.current) node.current.measureLayout(content, (_, y) => setPlace(y));
    },
    translateY,
  };
}
