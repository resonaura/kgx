/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { keepElementVisibleInScroll } from '@kgx/host';

/** Room for an icon over a short word, and more than a finger needs. */
const PLACE_MIN_PX = 60;

/**
 * Places share the bar equally while that leaves each enough room. Past that the bar scrolls, and
 * the last place in view is cut in half, which shows that there are more.
 */
export function sharedPlaceWidth(available: number, count: number): number {
  const equal = available / Math.max(1, count);
  if (equal >= PLACE_MIN_PX) return equal;
  const whole = Math.max(1, Math.floor(available / PLACE_MIN_PX - 0.5));
  return available / (whole + 0.5);
}

export interface RailScroll {
  /** The choices need more room than the bar has. */
  readonly active: boolean;
  readonly railRef: React.RefObject<unknown>;
  readonly selectedRef: React.RefObject<unknown>;
}

/** Says when a bar of choices has to scroll sideways, and keeps the chosen one in view. */
export function useRailScroll({
  needed,
  available,
  selectedIndex,
  reducedMotion,
}: {
  /** Width of all choices, or 0 while they are not measured. */
  readonly needed: number;
  readonly available: number;
  readonly selectedIndex: number;
  readonly reducedMotion: boolean;
}): RailScroll {
  const railRef = React.useRef<unknown>(null);
  const selectedRef = React.useRef<unknown>(null);
  const active = needed > 0 && available > 0 && needed > available + 1;
  React.useEffect(() => {
    if (!active || !railRef.current || !selectedRef.current) return;
    keepElementVisibleInScroll(railRef.current, selectedRef.current, {
      axis: 'x',
      align: 'center',
      reducedMotion,
    });
  }, [active, selectedIndex, reducedMotion]);
  return { active, railRef, selectedRef };
}
